"use client";

import { useCallback, useEffect, useState } from "react";
import {
  DEFAULT_LINKS_PREFERENCES,
  LINKS_PREFERENCES_STORAGE_KEY,
  LinksPreferences,
  normalizeLinksPreferences,
  parseStoredLinksPreferences,
} from "@/lib/linksPreferences";

export function useLinksPreferences() {
  const [preferences, setPreferences] = useState<LinksPreferences>(DEFAULT_LINKS_PREFERENCES);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    try {
      setPreferences(parseStoredLinksPreferences(window.localStorage.getItem(LINKS_PREFERENCES_STORAGE_KEY)));
    } catch {
      setPreferences(DEFAULT_LINKS_PREFERENCES);
    }
    setLoaded(true);
  }, []);

  const updatePreferences = useCallback((patch: Partial<LinksPreferences>) => {
    setPreferences((current) => {
      const next = normalizeLinksPreferences({ ...current, ...patch });
      try {
        window.localStorage.setItem(LINKS_PREFERENCES_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // Storage can be unavailable in hardened/private browsing contexts.
      }
      return next;
    });
  }, []);

  return { preferences, loaded, updatePreferences };
}
