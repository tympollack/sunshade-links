"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  BioLinkItem,
  BioProfile,
  BIO_THEMES,
  BIO_LIMITS,
  createEmptyBioProfile,
  isValidBioUsername,
  normalizeBioUsername,
} from "@/lib/bioStore";
import { useAuth } from "@/components/auth/AuthProvider";
import { RssFeedBlock } from "@/components/bio/blocks/RssFeedBlock";
import { AvatarChip, Skeleton } from "@digitalcanopy/ui";
import {
  Plus,
  Trash2,
  ExternalLink,
  Save,
  Check,
  Eye,
  Smartphone,
  Rss,
} from "lucide-react";

interface BioMeResponse {
  success?: boolean;
  data?: {
    profile: BioProfile | null;
    isPublished?: boolean;
    identity: {
      userId: string | null;
      tenantId: string | null;
      username: string | null;
      displayName: string | null;
      avatarUrl: string | null;
      email: string | null;
    };
  };
  error?: string;
}

function isHttpUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === "http:" || url.protocol === "https:";
  } catch {
    return false;
  }
}

function validateProfile(profile: BioProfile): string | null {
  if (!isValidBioUsername(profile.username)) {
    return "Username must be 3-32 lowercase letters, numbers, underscores, or hyphens, and cannot be a reserved route.";
  }
  if (!profile.displayName.trim()) return "Display name is required.";
  if (profile.displayName.trim().length > BIO_LIMITS.displayName) return `Display name must be ${BIO_LIMITS.displayName} characters or fewer.`;
  if (profile.tagline.trim().length > BIO_LIMITS.tagline) return `Tagline must be ${BIO_LIMITS.tagline} characters or fewer.`;
  if (profile.bio.trim().length > BIO_LIMITS.bio) return `Bio must be ${BIO_LIMITS.bio} characters or fewer.`;
  if (profile.avatarUrl && !isHttpUrl(profile.avatarUrl)) {
    return "Avatar override must be a valid http(s) URL.";
  }
  if (profile.rssFeedUrl && !isHttpUrl(profile.rssFeedUrl)) {
    return "RSS feed must be a valid http(s) URL.";
  }
  if (profile.links.length > BIO_LIMITS.links) return `Use ${BIO_LIMITS.links} bio links or fewer.`;
  const invalidLink = profile.links.find((link) =>
    !link.title.trim() ||
    link.title.trim().length > BIO_LIMITS.linkTitle ||
    !isHttpUrl(link.url) ||
    link.id.length > BIO_LIMITS.linkId ||
    (link.icon || "").length > BIO_LIMITS.linkIcon
  );
  if (invalidLink) return `Link "${invalidLink.title || "untitled"}" needs a valid title, id, icon, and http(s) URL within the documented limits.`;

  for (const [key, value] of Object.entries(profile.socials || {})) {
    if (!value) continue;
    if (key === "email") {
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) return "Email social link must be a valid email address.";
    } else if (!isHttpUrl(value)) {
      return `${key} social link must be a valid http(s) URL.`;
    }
  }
  return null;
}

function profileFromMeResponse(payload: BioMeResponse): { profile: BioProfile; persisted: boolean; publishedUsername: string | null } {
  const identity = payload.data?.identity;
  const persistedProfile = payload.data?.profile;
  if (persistedProfile) {
    return {
      persisted: true,
      publishedUsername: payload.data?.isPublished ? normalizeBioUsername(persistedProfile.username) : null,
      profile: {
        ...persistedProfile,
        links: Array.isArray(persistedProfile.links) ? persistedProfile.links : [],
        socials: persistedProfile.socials || {},
      },
    };
  }

  const username = normalizeBioUsername(identity?.username || "");
  const profile = createEmptyBioProfile(username);
  profile.displayName = identity?.displayName || username;
  profile.avatarUserId = identity?.userId || null;
  profile.legacyAvatarUrl = identity?.avatarUrl || null;
  return { profile, persisted: false, publishedUsername: null };
}

export default function BioBuilderPage() {
  const { session, loading: authLoading, authFetch } = useAuth();
  const [profile, setProfile] = useState<BioProfile | null>(null);
  const [profileLoading, setProfileLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [savedSuccess, setSavedSuccess] = useState(false);
  const [hasPersistedProfile, setHasPersistedProfile] = useState(false);
  const [publishedUsername, setPublishedUsername] = useState<string | null>(null);
  const [newLinkTitle, setNewLinkTitle] = useState("");
  const [newLinkUrl, setNewLinkUrl] = useState("");
  const [saving, setSaving] = useState(false);

  const loadProfile = useCallback(async () => {
    if (!session) return;
    setProfileLoading(true);
    setLoadError(null);
    try {
      const response = await authFetch("/api/v1/bio/me", { cache: "no-store" });
      const payload = (await response.json()) as BioMeResponse;
      if (!response.ok || payload.success === false) {
        throw new Error(payload.error || `Failed to load bio profile (${response.status})`);
      }
      const next = profileFromMeResponse(payload);
      setProfile(next.profile);
      setHasPersistedProfile(next.persisted);
      setPublishedUsername(next.publishedUsername);
    } catch (error) {
      setProfile(null);
      setHasPersistedProfile(false);
      setPublishedUsername(null);
      setLoadError(error instanceof Error ? error.message : "Failed to load bio profile");
    } finally {
      setProfileLoading(false);
    }
  }, [authFetch, session]);

  useEffect(() => {
    if (authLoading) return;
    if (!session) {
      setProfile(null);
      setPublishedUsername(null);
      setProfileLoading(false);
      return;
    }
    void loadProfile();
  }, [authLoading, session, loadProfile]);

  const updateProfile = (patch: Partial<BioProfile>) => {
    setProfile((previous) => (previous ? { ...previous, ...patch } : previous));
    setSavedSuccess(false);
  };

  const updateSocial = (key: keyof NonNullable<BioProfile["socials"]>, value: string) => {
    setProfile((previous) =>
      previous
        ? {
            ...previous,
            socials: {
              ...(previous.socials || {}),
              [key]: value,
            },
          }
        : previous
    );
    setSavedSuccess(false);
  };

  const validationError = profile ? validateProfile(profile) : null;

  const handleSave = async () => {
    if (!profile || saving) return;
    if (validationError) {
      setSaveError(validationError);
      return;
    }

    setSaving(true);
    setSaveError(null);
    try {
      const response = await authFetch(`/api/v1/bio/${encodeURIComponent(profile.username)}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(profile),
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok || payload.success === false) {
        throw new Error(payload.error || `Failed to save profile (${response.status})`);
      }
      const savedProfile = payload.data as BioProfile;
      setProfile({
        ...savedProfile,
        links: Array.isArray(savedProfile.links) ? savedProfile.links : [],
        socials: savedProfile.socials || {},
      });
      setHasPersistedProfile(true);
      setPublishedUsername(normalizeBioUsername(savedProfile.username));
      setSavedSuccess(true);
      window.setTimeout(() => setSavedSuccess(false), 3000);
    } catch (error) {
      setSaveError(error instanceof Error ? error.message : "Failed to save profile");
    } finally {
      setSaving(false);
    }
  };

  const handleAddLink = (event: React.FormEvent) => {
    event.preventDefault();
    if (!profile || !newLinkTitle.trim() || !newLinkUrl.trim()) return;

    const newLink: BioLinkItem = {
      id: `lnk-${Date.now()}`,
      title: newLinkTitle.trim(),
      url: newLinkUrl.trim(),
      isActive: true,
    };

    setProfile((previous) =>
      previous ? { ...previous, links: [...previous.links, newLink] } : previous
    );
    setSavedSuccess(false);
    setNewLinkTitle("");
    setNewLinkUrl("");
  };

  const handleToggleLink = (id: string) => {
    setProfile((previous) =>
      previous
        ? {
            ...previous,
            links: previous.links.map((link) =>
              link.id === id ? { ...link, isActive: !link.isActive } : link
            ),
          }
        : previous
    );
    setSavedSuccess(false);
  };

  const handleDeleteLink = (id: string) => {
    setProfile((previous) =>
      previous
        ? {
            ...previous,
            links: previous.links.filter((link) => link.id !== id),
          }
        : previous
    );
    setSavedSuccess(false);
  };

  if (authLoading || profileLoading) {
    return (
      <main className="mx-auto w-full max-w-7xl p-4 sm:p-6">
        <Skeleton height={56} tone="slate" />
        <div className="mt-6 grid grid-cols-1 gap-8 lg:grid-cols-12">
          <div className="space-y-5 lg:col-span-7">
            <Skeleton height={280} tone="slate" />
            <Skeleton height={150} tone="slate" />
            <Skeleton height={260} tone="slate" />
          </div>
          <div className="lg:col-span-5">
            <Skeleton height={680} tone="slate" className="rounded-[44px]" />
          </div>
        </div>
      </main>
    );
  }

  if (!session) {
    return (
      <main className="mx-auto flex min-h-[60vh] max-w-2xl flex-col items-center justify-center p-6 text-center">
        <h1 className="text-2xl font-bold text-white">Sign in to edit your bio page</h1>
        <p className="mt-3 text-sm text-slate-400">
          Bio pages are bound to the authenticated SunShade account. No hard-coded or local fallback persona is used.
        </p>
        <Link href="/login?next=/bio" className="mt-6 rounded-xl bg-amber-500 px-5 py-3 text-sm font-semibold text-slate-950 hover:bg-amber-400">
          Sign in with SunShade
        </Link>
      </main>
    );
  }

  if (loadError || !profile) {
    return (
      <main className="mx-auto flex min-h-[60vh] max-w-2xl flex-col items-center justify-center p-6 text-center">
        <h1 className="text-2xl font-bold text-white">Unable to load bio profile</h1>
        <p className="mt-3 text-sm text-red-300">{loadError || "The authenticated bio profile could not be loaded."}</p>
        <button
          type="button"
          onClick={() => void loadProfile()}
          className="mt-6 rounded-xl bg-amber-500 px-5 py-3 text-sm font-semibold text-slate-950 hover:bg-amber-400"
        >
          Retry
        </button>
      </main>
    );
  }

  const canPreview = Boolean(publishedUsername && isValidBioUsername(publishedUsername));
  const publicProfileHref = canPreview ? `/@${publishedUsername}` : "#";

  return (
    <div className="flex min-h-[100dvh] flex-col bg-slate-950 pb-[env(safe-area-inset-bottom,24px)] text-slate-100">
      <header className="sticky top-0 z-30 border-b border-slate-800 bg-slate-950/80 px-4 py-3.5 backdrop-blur sm:px-6">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-3">
            <Link href="/links" className="text-xs font-mono text-slate-400 transition hover:text-slate-200">
              ← Dashboard
            </Link>
            <span className="text-slate-600">/</span>
            <h1 className="truncate text-sm font-mono font-semibold text-amber-400">
              Bio Page Builder (@{profile.username || "unset"})
            </h1>
          </div>

          <div className="flex items-center gap-2">
            {canPreview ? (
              <a
                href={publicProfileHref}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-800 bg-slate-900 px-3 py-1.5 text-xs font-medium text-slate-300 transition hover:bg-slate-800"
              >
                <Eye className="h-3.5 w-3.5 text-slate-400" />
                <span>Preview Live</span>
              </a>
            ) : (
              <span className="inline-flex items-center gap-1.5 rounded-lg border border-slate-800 bg-slate-900 px-3 py-1.5 text-xs font-medium text-slate-500">
                <Eye className="h-3.5 w-3.5" />
                <span>{publishedUsername ? "Invalid published handle" : "Not published"}</span>
              </span>
            )}

            <button
              type="button"
              onClick={handleSave}
              disabled={saving || Boolean(validationError)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-amber-500 px-3 py-1.5 text-xs font-semibold text-slate-950 transition hover:bg-amber-400 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {savedSuccess ? <Check className="h-3.5 w-3.5" /> : <Save className="h-3.5 w-3.5" />}
              <span>{saving ? "Saving…" : savedSuccess ? "Saved!" : "Save Changes"}</span>
            </button>
          </div>
        </div>
      </header>

      <div className="mx-auto grid w-full max-w-7xl flex-1 grid-cols-1 gap-8 p-4 sm:p-6 lg:grid-cols-12">
        <div className="space-y-6 lg:col-span-7">
          {!hasPersistedProfile && (
            <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-200">
              This bio page has not been published yet. Defaults come from your authenticated SunShade identity; save to create your public profile.
            </div>
          )}
          {(saveError || validationError) && (
            <div className="rounded-xl border border-red-500/30 bg-red-500/10 p-3 text-xs text-red-200">
              {saveError || validationError}
            </div>
          )}

          <div className="space-y-4 rounded-2xl border border-slate-800 bg-slate-900/60 p-5">
            <h2 className="text-sm font-semibold uppercase tracking-wider text-slate-400">Profile Identity</h2>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-mono text-slate-400">Display Name</label>
                <input
                  type="text"
                  value={profile.displayName}
                  onChange={(event) => updateProfile({ displayName: event.target.value })}
                  className="w-full rounded-lg border border-slate-800 bg-slate-950 px-3 py-2 text-sm text-slate-200 focus:border-amber-500 focus:outline-none"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-mono text-slate-400">Username Handle</label>
                <input
                  type="text"
                  value={profile.username}
                  onChange={(event) => updateProfile({ username: normalizeBioUsername(event.target.value) })}
                  className="w-full rounded-lg border border-slate-800 bg-slate-950 px-3 py-2 text-sm text-slate-200 focus:border-amber-500 focus:outline-none"
                />
                <p className="mt-1 text-[11px] text-slate-500">Lowercase letters, numbers, underscores, and hyphens. Reserved app routes are blocked.</p>
              </div>
            </div>

            <div>
              <label className="mb-1 block text-xs font-mono text-slate-400">Tagline</label>
              <input
                type="text"
                value={profile.tagline}
                onChange={(event) => updateProfile({ tagline: event.target.value })}
                className="w-full rounded-lg border border-slate-800 bg-slate-950 px-3 py-2 text-sm text-slate-200 focus:border-amber-500 focus:outline-none"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-mono text-slate-400">Bio Description</label>
              <textarea
                rows={3}
                value={profile.bio}
                onChange={(event) => updateProfile({ bio: event.target.value })}
                className="w-full resize-none rounded-lg border border-slate-800 bg-slate-950 px-3 py-2 text-sm text-slate-200 focus:border-amber-500 focus:outline-none"
              />
            </div>

            <div>
              <div className="mb-1 flex items-center justify-between gap-3">
                <label className="block text-xs font-mono text-slate-400">Manual Avatar Override URL</label>
                {profile.avatarUrl && (
                  <button
                    type="button"
                    onClick={() => updateProfile({ avatarUrl: "" })}
                    className="text-[11px] font-mono text-amber-300 hover:text-amber-200"
                  >
                    Use Avatar Studio default
                  </button>
                )}
              </div>
              <input
                type="url"
                value={profile.avatarUrl}
                onChange={(event) => updateProfile({ avatarUrl: event.target.value.trim() })}
                placeholder="Leave blank to use Avatar Studio"
                className="w-full rounded-lg border border-slate-800 bg-slate-950 px-3 py-2 font-mono text-xs text-slate-200 focus:border-amber-500 focus:outline-none"
              />
              <p className="mt-1 text-[11px] text-slate-500">
                Resolution order: manual override → Avatar Studio render → account avatar. Legacy generated placeholder avatars are rejected by the API.
              </p>
            </div>
          </div>

          <div className="space-y-3 rounded-2xl border border-slate-800 bg-slate-900/60 p-5">
            <h2 className="text-sm font-semibold uppercase tracking-wider text-slate-400">Visual Theme</h2>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              {BIO_THEMES.map((theme) => (
                <button
                  key={theme}
                  type="button"
                  onClick={() => updateProfile({ theme })}
                  className={`rounded-xl border p-3 text-center text-xs font-medium capitalize transition ${
                    profile.theme === theme
                      ? "border-amber-500 bg-amber-500/10 font-semibold text-amber-300"
                      : "border-slate-800 bg-slate-950/60 text-slate-400 hover:border-slate-700"
                  }`}
                >
                  {theme}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-4 rounded-2xl border border-slate-800 bg-slate-900/60 p-5">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold uppercase tracking-wider text-slate-400">Bio Links</h2>
              <span className="text-xs font-mono text-slate-500">{profile.links.length} total</span>
            </div>

            <div className="space-y-2">
              {profile.links.length === 0 && (
                <div className="rounded-xl border border-dashed border-slate-800 p-4 text-center text-xs text-slate-500">
                  No bio links yet. Add your first public destination below.
                </div>
              )}
              {profile.links.map((link) => (
                <div
                  key={link.id}
                  className="flex items-center justify-between gap-3 rounded-xl border border-slate-800 bg-slate-950/80 p-3"
                >
                  <div className="min-w-0 flex-1">
                    <p className={`truncate text-sm font-medium ${link.isActive ? "text-slate-200" : "text-slate-500 line-through"}`}>
                      {link.title}
                    </p>
                    <p className="truncate text-xs font-mono text-slate-500">{link.url}</p>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => handleToggleLink(link.id)}
                      className={`rounded-md border px-2.5 py-1 font-mono text-xs transition ${
                        link.isActive
                          ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-400"
                          : "border-slate-800 bg-slate-900 text-slate-500"
                      }`}
                    >
                      {link.isActive ? "Active" : "Disabled"}
                    </button>

                    <button
                      type="button"
                      onClick={() => handleDeleteLink(link.id)}
                      className="p-1.5 text-slate-500 transition hover:text-red-400"
                      aria-label="Delete link"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>

            <form onSubmit={handleAddLink} className="space-y-3 rounded-xl border border-dashed border-slate-800 bg-slate-950/40 p-3.5">
              <h3 className="text-xs font-mono font-medium text-slate-400">Add New Link Card</h3>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <input
                  type="text"
                  placeholder="Label (e.g. My Newsletter)"
                  value={newLinkTitle}
                  onChange={(event) => setNewLinkTitle(event.target.value)}
                  className="rounded-lg border border-slate-800 bg-slate-900 px-3 py-1.5 text-xs text-slate-200 focus:border-amber-500 focus:outline-none"
                />
                <input
                  type="url"
                  placeholder="https://example.com"
                  value={newLinkUrl}
                  onChange={(event) => setNewLinkUrl(event.target.value)}
                  className="rounded-lg border border-slate-800 bg-slate-900 px-3 py-1.5 font-mono text-xs text-slate-200 focus:border-amber-500 focus:outline-none"
                />
              </div>
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 rounded-lg bg-slate-800 px-3 py-1.5 text-xs font-medium text-slate-200 transition hover:bg-slate-700"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Add Link</span>
              </button>
            </form>
          </div>

          <div className="space-y-4 rounded-2xl border border-slate-800 bg-slate-900/60 p-5">
            <h2 className="text-sm font-semibold uppercase tracking-wider text-slate-400">Social Links</h2>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {([
                ["website", "Website URL", "https://example.com"],
                ["github", "GitHub URL", "https://github.com/username"],
                ["twitter", "Twitter/X URL", "https://x.com/username"],
                ["bluesky", "Bluesky URL", "https://bsky.app/profile/username"],
                ["discord", "Discord URL", "https://discord.gg/invite"],
                ["email", "Email address", "you@example.com"],
              ] as const).map(([key, label, placeholder]) => (
                <div key={key}>
                  <label className="mb-1 block text-xs font-mono text-slate-400">{label}</label>
                  <input
                    type={key === "email" ? "email" : "url"}
                    value={profile.socials?.[key] || ""}
                    placeholder={placeholder}
                    onChange={(event) => updateSocial(key, event.target.value.trim())}
                    className="w-full rounded-lg border border-slate-800 bg-slate-950 px-3 py-2 font-mono text-xs text-slate-200 focus:border-amber-500 focus:outline-none"
                  />
                </div>
              ))}
            </div>
          </div>

          <div className="space-y-3 rounded-2xl border border-slate-800 bg-slate-900/60 p-5">
            <div className="flex items-center gap-2 text-sm font-semibold uppercase tracking-wider text-slate-400">
              <Rss className="h-4 w-4 text-amber-500" />
              <span>RSS / Atom Feed Syndication</span>
            </div>
            <p className="text-xs text-slate-400">
              Syndicate real feed items onto your public bio profile. The preview below uses the same live loading, error, and empty states as the public page.
            </p>
            <input
              type="url"
              placeholder="https://blog.example.com/rss.xml"
              value={profile.rssFeedUrl || ""}
              onChange={(event) => updateProfile({ rssFeedUrl: event.target.value.trim() })}
              className="w-full rounded-lg border border-slate-800 bg-slate-950 px-3 py-2 font-mono text-xs text-slate-200 focus:border-amber-500 focus:outline-none"
            />
          </div>
        </div>

        <div className="flex flex-col items-center lg:col-span-5">
          <div className="sticky top-20 flex flex-col items-center space-y-3">
            <div className="flex items-center gap-2 text-xs font-mono text-slate-400">
              <Smartphone className="h-4 w-4" />
              <span>Live Mobile Preview</span>
            </div>

            <div className="scrollbar-none relative flex h-[680px] w-[340px] flex-col items-center overflow-y-auto rounded-[44px] border-4 border-slate-800 bg-slate-950 p-4 text-center shadow-2xl">
              <div className="mb-4 h-4 w-24 flex-shrink-0 rounded-full bg-slate-800" />

              <div className="relative mb-3 flex-shrink-0">
                <AvatarChip
                  userId={profile.avatarUrl || profile.studioAvatarUrl ? null : profile.avatarUserId}
                  src={profile.avatarUrl || profile.studioAvatarUrl || null}
                  fallbackUrl={profile.avatarUrl ? profile.studioAvatarUrl || profile.legacyAvatarUrl : profile.legacyAvatarUrl}
                  displayName={profile.displayName || profile.username}
                  resolution="profile"
                  size={80}
                  className="border-2 border-amber-500/80 bg-slate-900 shadow"
                />
              </div>

              <h3 className="line-clamp-1 text-base font-bold text-white">{profile.displayName || "Unnamed profile"}</h3>
              <p className="text-[11px] font-mono text-slate-400">@{profile.username || "unset"}</p>
              {profile.tagline && <p className="mt-0.5 text-[11px] text-amber-400">{profile.tagline}</p>}
              {profile.bio && (
                <p className="mt-1.5 line-clamp-3 max-w-[240px] text-[11px] text-slate-400">
                  {profile.bio}
                </p>
              )}

              <div className="mt-4 w-full flex-1 space-y-2">
                {profile.links
                  .filter((link) => link.isActive)
                  .map((link) => (
                    <div
                      key={link.id}
                      className="flex items-center justify-between rounded-xl border border-slate-800 bg-slate-900/80 p-3 text-xs font-semibold text-slate-200"
                    >
                      <span className="truncate">{link.title}</span>
                      <ExternalLink className="h-3.5 w-3.5 flex-shrink-0 text-slate-500" />
                    </div>
                  ))}

                {profile.rssFeedUrl && isHttpUrl(profile.rssFeedUrl) && (
                  <div className="text-left [&_a]:pointer-events-none [&_h4]:text-[11px] [&_p]:text-[10px]">
                    <RssFeedBlock key={profile.rssFeedUrl} feedUrl={profile.rssFeedUrl} maxItems={2} useProxy />
                  </div>
                )}
              </div>

              <div className="mt-4 h-1 w-28 flex-shrink-0 rounded-full bg-slate-700" />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
