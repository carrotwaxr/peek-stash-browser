import React, {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  customThemeKey,
  isBuiltInThemeKey,
  parseCustomThemeKey,
} from "@peek/shared-types/themes.js";
import { apiGet } from "../api";
import { getErrorMessage } from "../api/client";
import {
  useUpdateUserSettings,
  useUserSettings,
} from "../api/hooks/useUserSettings";
import { useAuth } from "../hooks/useAuth";
import { showError } from "../utils/toast";
import {
  type CustomTheme,
  ThemeContext,
  type ThemeDefinition,
} from "./ThemeContext";
import {
  clearLegacyThemeKey,
  readLegacyThemeKey,
  readStoredThemeKey,
  writeCachedThemeVars,
} from "./themeCache";
import {
  themes as builtInThemes,
  defaultTheme,
  generateThemeCSSVars,
} from "./themes";

const builtIns = builtInThemes as Record<string, ThemeDefinition>;
const fallbackTheme: ThemeDefinition = builtInThemes[defaultTheme];

/** The built-in themes plus the user's custom ones, keyed `custom-<id>` */
const mergeThemes = (
  customThemes: CustomTheme[]
): Record<string, ThemeDefinition> => {
  const merged: Record<string, ThemeDefinition> = { ...builtIns };
  customThemes.forEach((customTheme) => {
    merged[customThemeKey(customTheme.id)] = {
      name: customTheme.name,
      properties: generateThemeCSSVars(customTheme.config),
      isCustom: true,
      id: customTheme.id,
    };
  });
  return merged;
};

/**
 * The theme follows the account: the theme the user chose, else the server
 * default an admin set. Until the settings load, and signed out, it is the key
 * this browser last painted, else peek. A key that names no theme paints
 * peek, except a custom key while the custom themes are still loading, which
 * keeps what is painted (the cached variables `main.tsx` applied, or
 * base.css's peek defaults), so the page is never unstyled.
 */
export const ThemeProvider = ({ children }: { children: React.ReactNode }) => {
  const { isAuthenticated, isLoading: authLoading } = useAuth();
  const { data: settingsData, isPending: settingsPending } = useUserSettings();
  const { mutate: saveSettings } = useUpdateUserSettings();
  const [customThemes, setCustomThemes] = useState<CustomTheme[]>([]);
  const [customThemesLoaded, setCustomThemesLoaded] = useState(false);
  const [allThemes, setAllThemesState] =
    useState<Record<string, ThemeDefinition>>(builtIns);
  // What changeTheme validates against: set with the state, so a caller that
  // awaits refreshCustomThemes and then selects the new key in the same tick
  // does not read the closure of the render before the refresh.
  const allThemesRef = useRef(allThemes);
  const setAllThemes = (next: Record<string, ThemeDefinition>) => {
    allThemesRef.current = next;
    setAllThemesState(next);
  };

  // The key this browser painted last; the provider keeps it current, so
  // after sign-out the last theme stays on the login page
  const [localKey, setLocalKey] = useState(readStoredThemeKey);
  // A choice this browser kept from before the account held it, uploaded once
  // below
  const [legacyKey] = useState(readLegacyThemeKey);
  const uploadSettledRef = useRef(false);

  const settings = isAuthenticated ? settingsData?.settings : undefined;
  const chosenTheme = settings?.theme;
  const serverDefaultKey = settings?.serverDefaultTheme.key ?? defaultTheme;
  const serverDefaultCustom = settings?.serverDefaultTheme.custom ?? null;
  // The admin's custom theme, which other users' own list does not hold
  const serverDefaultTheme = useMemo<ThemeDefinition>(
    () =>
      serverDefaultCustom
        ? {
            name: serverDefaultCustom.name,
            properties: generateThemeCSSVars(serverDefaultCustom.config),
            isCustom: true,
          }
        : (builtIns[serverDefaultKey] ?? fallbackTheme),
    [serverDefaultCustom, serverDefaultKey]
  );
  const findTheme = (key: string): ThemeDefinition | undefined =>
    allThemes[key] ??
    (settings && key === serverDefaultKey ? serverDefaultTheme : undefined);

  const requestedKey = settings
    ? (settings.theme ?? serverDefaultKey)
    : (localKey ?? defaultTheme);
  // A custom key is the user's own or the server default's: both have to load
  const customThemesPending =
    authLoading ||
    (isAuthenticated && (!customThemesLoaded || settingsPending));
  // null: a custom theme still loading, so what is painted stays
  const resolvedKey = findTheme(requestedKey)
    ? requestedKey
    : customThemesPending && parseCustomThemeKey(requestedKey) !== null
      ? null
      : defaultTheme;
  const currentTheme = resolvedKey ?? requestedKey;
  const currentDefinition = findTheme(currentTheme);

  // Load custom themes once auth has resolved, and only for a signed-in user:
  // a signed-out request answers 401, and apiFetch then reloads the page at
  // /login while the router is already redirecting there.
  useEffect(() => {
    if (authLoading) return;
    if (!isAuthenticated) {
      setCustomThemes([]);
      setAllThemes(builtIns);
      setCustomThemesLoaded(false);
      return;
    }

    // A response that lands after sign-out (or a later load) is dropped.
    let cancelled = false;
    const loadCustomThemes = async () => {
      try {
        const data = await apiGet<{
          themes?: CustomTheme[];
        }>("/themes/custom");
        if (cancelled) return;
        const themes = data.themes ?? [];
        setCustomThemes(themes);
        setAllThemes(mergeThemes(themes));
      } catch (error) {
        if (cancelled) return;
        // If the API call fails, just use built-in themes
        console.error("Failed to load custom themes:", error);
        setAllThemes(builtIns);
      }
      setCustomThemesLoaded(true);
    };

    void loadCustomThemes();
    return () => {
      cancelled = true;
    };
  }, [isAuthenticated, authLoading]);

  // Before the account held a theme it lived in each browser: upload this
  // browser's key once, when it is a theme of this user's (built-in or their
  // own custom theme). Another user's custom key is never saved, nor is peek,
  // which those browsers also held when nobody had chosen a theme.
  useEffect(() => {
    if (uploadSettledRef.current || !isAuthenticated || !settingsData) return;
    if (
      settingsData.settings.theme !== null ||
      legacyKey === null ||
      legacyKey === defaultTheme
    ) {
      uploadSettledRef.current = true;
      clearLegacyThemeKey();
      return;
    }
    if (!isBuiltInThemeKey(legacyKey) && !customThemesLoaded) return;
    uploadSettledRef.current = true;
    if (allThemes[legacyKey]) {
      saveSettings({ theme: legacyKey }, { onSuccess: clearLegacyThemeKey });
    } else {
      clearLegacyThemeKey();
    }
  }, [
    isAuthenticated,
    settingsData,
    legacyKey,
    customThemesLoaded,
    allThemes,
    saveSettings,
  ]);

  // Paint before the browser does, and remember what was painted
  useLayoutEffect(() => {
    if (resolvedKey === null) return;
    const theme = currentDefinition ?? fallbackTheme;
    const root = document.documentElement;
    Object.entries(theme.properties).forEach(([property, value]) => {
      root.style.setProperty(property, value);
    });
    writeCachedThemeVars(resolvedKey, theme.properties);
    setLocalKey(resolvedKey);
  }, [resolvedKey, currentDefinition]);

  const changeTheme = (themeKey: string | null) => {
    if (themeKey !== null) {
      if (!allThemesRef.current[themeKey]) return;
      setLocalKey(themeKey);
    }
    // The settings cache takes the key at once; a refused save refetches it,
    // so the stored theme applies again
    saveSettings(
      { theme: themeKey },
      {
        onError: (err) =>
          showError(getErrorMessage(err, "Couldn't save the theme")),
      }
    );
  };

  const refreshCustomThemes = async () => {
    try {
      const data = await apiGet<{
        themes?: CustomTheme[];
      }>("/themes/custom");
      const themes = data.themes ?? [];
      setCustomThemes(themes);
      setAllThemes(mergeThemes(themes));
      setCustomThemesLoaded(true);
    } catch (error) {
      console.error("Failed to refresh custom themes:", error);
    }
  };

  const value = {
    currentTheme,
    chosenTheme,
    serverDefault: {
      key: serverDefaultKey,
      // The admin's own list has a rename they just made
      name: (allThemes[serverDefaultKey] ?? serverDefaultTheme).name,
    },
    changeTheme,
    theme: currentDefinition,
    availableThemes: Object.entries(allThemes).map(([key, theme]) => ({
      key,
      name: theme.name,
      isCustom: theme.isCustom ?? false,
    })),
    customThemes,
    refreshCustomThemes,
  };

  return (
    <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>
  );
};
