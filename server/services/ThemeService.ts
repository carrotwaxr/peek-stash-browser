/**
 * Which theme applies: the user's own choice, else the server default an
 * admin set, else peek. Keys are checked on every read, so a key naming a
 * theme that is gone reads as no choice.
 */
import {
  STANDARD_THEME_KEY,
  type ServerDefaultTheme,
  type ThemeConfig,
  isBuiltInThemeKey,
  parseCustomThemeKey,
} from "@peek/shared-types/themes.js";
import prisma from "../prisma/singleton.js";

const STANDARD_THEME: ServerDefaultTheme = {
  key: STANDARD_THEME_KEY,
  custom: null,
};

/**
 * A stored theme the user can use, else null: a built-in key, or `custom-<n>`
 * with `n` one of the user's own custom themes. The column defaults to "dark",
 * which was never a key, so a user who never chose reads null.
 */
export async function resolveStoredTheme(
  stored: string | null | undefined,
  userId: number
): Promise<string | null> {
  if (stored === null || stored === undefined) return null;
  if (isBuiltInThemeKey(stored)) return stored;
  const customId = parseCustomThemeKey(stored);
  if (customId === null) return null;
  const owned = await prisma.customTheme.findFirst({
    where: { id: customId, userId },
    select: { id: true },
  });
  return owned ? stored : null;
}

/**
 * The theme of every user who chose none. A custom one is read live, so the
 * admin's edits reach everyone; it applies only while its owner is an admin,
 * so a demoted one cannot keep restyling the server.
 */
export async function getServerDefaultTheme(): Promise<ServerDefaultTheme> {
  const settings = await prisma.serverSettings.findUnique({
    where: { id: 1 },
    select: { defaultTheme: true },
  });
  const key = settings?.defaultTheme;
  if (isBuiltInThemeKey(key)) return { key, custom: null };
  const customId = parseCustomThemeKey(key);
  if (!key || customId === null) return STANDARD_THEME;
  const theme = await prisma.customTheme.findFirst({
    where: { id: customId, user: { role: "ADMIN" } },
    select: { name: true, config: true },
  });
  if (!theme) return STANDARD_THEME;
  // Written only through validateThemeConfig
  const config = theme.config as unknown as ThemeConfig;
  return { key, custom: { name: theme.name, config } };
}

/** Store the server default; the caller has checked the key. */
export async function setServerDefaultTheme(key: string | null): Promise<void> {
  await prisma.serverSettings.upsert({
    where: { id: 1 },
    create: { id: 1, defaultTheme: key },
    update: { defaultTheme: key },
  });
}
