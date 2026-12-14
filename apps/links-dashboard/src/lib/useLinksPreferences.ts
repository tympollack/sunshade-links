"use client";

import { useCallback, useEffect, useState } from "react";
import {
  DEFAULT_LINKS_PREFERENCES,
  LINKS_PREFERENCES_STORAGE_KEY,
  LinksPreferences,
  linksPreferencesStorageKey,
  normalizeLinksPreferences,
  parseStoredLinksPreferencesOrNull,
} from "@/lib/linksPreferences";

interface PreferencesState {
  storageKey: string | null;
  preferences: LinksPreferences;
  loaded: boolean;
  legacyPreferences: LinksPreferences | null;
}

const INITIAL_STATE: PreferencesState = {
  storageKey: null,
  preferences: DEFAULT_LINKS_PREFERENCES,
  loaded: false,
  legacyPreferences: null,
};

/**
 * Loads browser-local dashboard preferences for one authenticated user.
 * Preferences deliberately do not load or persist until a user id is known;
 * otherwise one account's channel defaults would leak into another account on
 * a shared browser profile.
 */
export function useLinksPreferences(userId?: string | null) {
  const storageKey = userId ? linksPreferencesStorageKey(userId) : null;
  const [state, setState] = useState<PreferencesState>(INITIAL_STATE);

  useEffect(() => {
    if (!storageKey) {
      setState(INITIAL_STATE);
      return;
    }

    let preferences = DEFAULT_LINKS_PREFERENCES;
    let legacyPreferences: LinksPreferences | null = null;
    try {
      const scopedPreferences = parseStoredLinksPreferencesOrNull(window.localStorage.getItem(storageKey));
      if (scopedPreferences) {
        preferences = scopedPreferences;
      } else {
        // The pre-upgrade browser-wide key has no owner metadata. Surface it
        // for explicit import in Settings rather than copying it silently into
        // every account that uses this browser.
        legacyPreferences = parseStoredLinksPreferencesOrNull(window.localStorage.getItem(LINKS_PREFERENCES_STORAGE_KEY));
      }
    } catch {
      preferences = DEFAULT_LINKS_PREFERENCES;
      legacyPreferences = null;
    }
    setState({ storageKey, preferences, loaded: true, legacyPreferences });
  }, [storageKey]);

  const updatePreferences = useCallback((patch: Partial<LinksPreferences>) => {
    if (!storageKey) return;
    setState((current) => {
      const currentPreferences = current.storageKey === storageKey ? current.preferences : DEFAULT_LINKS_PREFERENCES;
      const next = normalizeLinksPreferences({ ...currentPreferences, ...patch });
      try {
        window.localStorage.setItem(storageKey, JSON.stringify(next));
      } catch {
        // Storage can be unavailable in hardened/private browsing contexts.
      }
      return { storageKey, preferences: next, loaded: true, legacyPreferences: current.legacyPreferences };
    });
  }, [storageKey]);

  const importLegacyPreferences = useCallback(() => {
    if (!storageKey) return;
    try {
      const legacyPreferences = parseStoredLinksPreferencesOrNull(window.localStorage.getItem(LINKS_PREFERENCES_STORAGE_KEY));
      if (!legacyPreferences) return;
      window.localStorage.setItem(storageKey, JSON.stringify(legacyPreferences));
      window.localStorage.removeItem(LINKS_PREFERENCES_STORAGE_KEY);
      setState({ storageKey, preferences: legacyPreferences, loaded: true, legacyPreferences: null });
    } catch {
      // Storage can be unavailable in hardened/private browsing contexts.
    }
  }, [storageKey]);

  const isCurrentKey = state.storageKey === storageKey;
  return {
    preferences: isCurrentKey ? state.preferences : DEFAULT_LINKS_PREFERENCES,
    loaded: Boolean(storageKey && isCurrentKey && state.loaded),
    legacyPreferences: isCurrentKey ? state.legacyPreferences : null,
    updatePreferences,
    importLegacyPreferences,
  };
}
