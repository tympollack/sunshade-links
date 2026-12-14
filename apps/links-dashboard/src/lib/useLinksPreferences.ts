"use client";

import { useCallback, useEffect, useState } from "react";
import {
  DEFAULT_LINKS_PREFERENCES,
  LinksPreferences,
  linksPreferencesStorageKey,
  normalizeLinksPreferences,
  parseStoredLinksPreferences,
} from "@/lib/linksPreferences";

interface PreferencesState {
  storageKey: string | null;
  preferences: LinksPreferences;
  loaded: boolean;
}

const INITIAL_STATE: PreferencesState = {
  storageKey: null,
  preferences: DEFAULT_LINKS_PREFERENCES,
  loaded: false,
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
    try {
      preferences = parseStoredLinksPreferences(window.localStorage.getItem(storageKey));
    } catch {
      preferences = DEFAULT_LINKS_PREFERENCES;
    }
    setState({ storageKey, preferences, loaded: true });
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
      return { storageKey, preferences: next, loaded: true };
    });
  }, [storageKey]);

  const isCurrentKey = state.storageKey === storageKey;
  return {
    preferences: isCurrentKey ? state.preferences : DEFAULT_LINKS_PREFERENCES,
    loaded: Boolean(storageKey && isCurrentKey && state.loaded),
    updatePreferences,
  };
}
