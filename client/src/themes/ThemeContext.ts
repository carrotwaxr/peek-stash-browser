import { createContext } from "react";
import type { ThemeConfig } from "./themes";

export interface ThemeDefinition {
  name: string;
  properties: Record<string, string>;
  isCustom?: boolean;
  id?: number;
}

export interface CustomTheme {
  id: number;
  name: string;
  config: ThemeConfig;
}

export interface AvailableTheme {
  key: string;
  name: string;
  isCustom: boolean;
}

export interface ThemeContextValue {
  /** The key of the theme shown */
  currentTheme: string;
  /**
   * The key the user chose, null while they use the server default, undefined
   * until their settings load
   */
  chosenTheme: string | null | undefined;
  /** What applies to users who chose none */
  serverDefault: { key: string; name: string };
  /** Choose a theme; null goes back to the server default */
  changeTheme: (themeKey: string | null) => void;
  theme: ThemeDefinition | undefined;
  availableThemes: AvailableTheme[];
  customThemes: CustomTheme[];
  refreshCustomThemes: () => Promise<void>;
}

export const ThemeContext = createContext<ThemeContextValue | undefined>(
  undefined
);
