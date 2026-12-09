export const PAGES_COMPATIBILITY_DATE = '2026-11-01';
export const PAGES_COMPATIBILITY_FLAGS = ['nodejs_compat'];

export function buildPagesDeploymentConfig(existingConfig = {}) {
  const existingFlags = Array.isArray(existingConfig?.compatibility_flags)
    ? existingConfig.compatibility_flags
    : [];
  const mergedFlags = Array.from(new Set([...existingFlags, ...PAGES_COMPATIBILITY_FLAGS]));
  return {
    compatibility_date: existingConfig?.compatibility_date || PAGES_COMPATIBILITY_DATE,
    compatibility_flags: mergedFlags,
  };
}

export function hasRequiredPagesCompatibility(config) {
  return Boolean(
    config?.compatibility_date &&
    Array.isArray(config?.compatibility_flags) &&
    PAGES_COMPATIBILITY_FLAGS.every((flag) => config.compatibility_flags.includes(flag))
  );
}

export async function reconcilePagesProjectCompatibility({
  projectName,
  accountId,
  cfRequest,
  parseErrorMessage,
}) {
  const existing = await cfRequest(`/accounts/${accountId}/pages/projects/${projectName}`);
  if (existing.ok) {
    const project = existing.payload.result || {};
    const existingPreview = project.deployment_configs?.preview;
    const existingProd = project.deployment_configs?.production;

    if (hasRequiredPagesCompatibility(existingPreview) && hasRequiredPagesCompatibility(existingProd)) {
      console.log(`[cf:provision] Pages project "${projectName}" already exists with required Node compatibility.`);
      return project;
    }

    const patched = await cfRequest(`/accounts/${accountId}/pages/projects/${projectName}`, {
      method: 'PATCH',
      body: JSON.stringify({
        deployment_configs: {
          preview: buildPagesDeploymentConfig(existingPreview),
          production: buildPagesDeploymentConfig(existingProd),
        },
      }),
    });

    if (!patched.ok) {
      const detail = parseErrorMessage(patched.payload, `HTTP ${patched.status}`);
      throw new Error(
        `Failed to update Pages project "${projectName}" compatibility settings: ${detail}.\n` +
        `  -> Ensure token has "Account > Cloudflare Pages > Edit" permission.`
      );
    }

    console.log(`[cf:provision] Updated Pages project "${projectName}" with compatibility_date and nodejs_compat for preview & production.`);
    return patched.payload.result;
  }

  const created = await cfRequest(`/accounts/${accountId}/pages/projects`, {
    method: 'POST',
    body: JSON.stringify({
      name: projectName,
      production_branch: 'main',
      deployment_configs: {
        preview: buildPagesDeploymentConfig(),
        production: buildPagesDeploymentConfig(),
      },
    }),
  });

  if (!created.ok) {
    const detail = parseErrorMessage(created.payload, `HTTP ${created.status}`);
    throw new Error(
      `Failed to create Pages project "${projectName}": ${detail}.\n` +
      `  -> Ensure token has "Account > Cloudflare Pages > Edit" permission.`
    );
  }

  console.log(`[cf:provision] Created Pages project "${projectName}" with nodejs_compat enabled.`);
  return created.payload.result;
}
