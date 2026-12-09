import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { buildStaticHealthPayload } from '@digitalcanopy/health';

const rootDir = fileURLToPath(new URL('../', import.meta.url));
const payload = buildStaticHealthPayload({
  appId: 'sunshade-links',
  displayName: 'SunShade Links',
  rootDir,
  includeDependencies: true,
});

const manifest = {
  appId: payload.appId,
  displayName: payload.displayName,
  version: payload.version,
  deploymentTimestamp: payload.deploymentTimestamp,
  build: payload.build,
  dependencies: payload.dependencies || { digitalCanopy: {} },
};

writeFileSync(
  new URL('../src/lib/healthManifest.generated.json', import.meta.url),
  `${JSON.stringify(manifest, null, 2)}\n`,
  'utf-8'
);
