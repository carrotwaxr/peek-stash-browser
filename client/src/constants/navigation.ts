import type { LandingPagePreference, ManagedSection } from "@peek/shared-types";
import { ENTITY_ICON_NAMES } from "./entityIcons";

/**
 * The pages a signed-out visitor can open. `App.tsx` declares their routes
 * from here, and `apiFetch` never sends a 401 on one of them to the login
 * page: that would reload the login or setup page, or throw the visitor out
 * of a password reset.
 */
export const PUBLIC_ROUTES = {
  login: "/login",
  setup: "/setup",
  forgotPassword: "/forgot-password",
} as const;

const PUBLIC_PATHS: ReadonlySet<string> = new Set(Object.values(PUBLIC_ROUTES));

/** True on a public page; a trailing slash matches, as the router does. */
export const isPublicRoute = (pathname: string): boolean =>
  PUBLIC_PATHS.has(pathname.replace(/(.)\/+$/, "$1"));

/**
 * Navigation item definitions with stable keys
 * These keys should NEVER change even if display names or paths are updated
 */
export const NAV_DEFINITIONS = [
  {
    key: "scenes",
    name: "Scenes",
    path: "/scenes",
    icon: ENTITY_ICON_NAMES.scene,
    description: "Browse all scenes in your library",
  },
  {
    key: "recommended",
    name: "Recommended",
    path: "/recommended",
    icon: "sparkles",
    description: "Scenes picked from your own ratings, favorites and watching",
  },
  {
    key: "performers",
    name: "Performers",
    path: "/performers",
    icon: ENTITY_ICON_NAMES.performer,
    description: "Browse performers in your library",
  },
  {
    key: "studios",
    name: "Studios",
    path: "/studios",
    icon: ENTITY_ICON_NAMES.studio,
    description: "Browse studios in your library",
  },
  {
    key: "tags",
    name: "Tags",
    path: "/tags",
    icon: ENTITY_ICON_NAMES.tag,
    description: "Browse tags in your library",
  },
  {
    key: "groups",
    name: "Collections",
    path: "/collections",
    icon: ENTITY_ICON_NAMES.group,
    description: "Browse collections and movies in your library",
  },
  {
    key: "galleries",
    name: "Galleries",
    path: "/galleries",
    icon: ENTITY_ICON_NAMES.gallery,
    description: "Browse image galleries in your library",
  },
  {
    key: "images",
    name: "Images",
    path: "/images",
    icon: ENTITY_ICON_NAMES.image,
    description: "Browse all images in your library",
  },
  {
    key: "playlists",
    name: "Playlists",
    path: "/playlists",
    icon: ENTITY_ICON_NAMES.playlist,
    description: "Manage your custom playlists",
  },
  {
    key: "clips",
    name: "Clips",
    path: "/clips",
    icon: ENTITY_ICON_NAMES.clip,
    description: "Browse scene clips and markers",
  },
];

/**
 * Landing page options for post-login redirect
 * Order matters - this is the display order in settings
 */
export const LANDING_PAGE_OPTIONS = [
  { key: "home", label: "Home", path: "/" },
  { key: "scenes", label: "Scenes", path: "/scenes" },
  { key: "performers", label: "Performers", path: "/performers" },
  { key: "studios", label: "Studios", path: "/studios" },
  { key: "tags", label: "Tags", path: "/tags" },
  { key: "collections", label: "Collections", path: "/collections" },
  { key: "galleries", label: "Galleries", path: "/galleries" },
  { key: "images", label: "Images", path: "/images" },
  { key: "playlists", label: "Playlists", path: "/playlists" },
  { key: "clips", label: "Clips", path: "/clips" },
  { key: "recommended", label: "Recommended", path: "/recommended" },
  { key: "watch-history", label: "Watch History", path: "/watch-history" },
  { key: "user-stats", label: "User Stats", path: "/user-stats" },
];

/**
 * Get the path for a landing page key
 * @param {string} key - Landing page key
 * @returns {string} Path for the landing page, defaults to "/"
 */
export const getLandingPagePath = (key: string | undefined) => {
  const option = LANDING_PAGE_OPTIONS.find((opt) => opt.key === key);
  return option?.path || "/";
};

/**
 * Get the landing page destination based on user preference
 * @param {Object} preference - User's landing page preference {pages: string[], randomize: boolean}
 * @param {string} [currentPath] - Current path to exclude from random selection
 * @returns {string} Path to navigate to
 */
export const getLandingPage = (
  preference: LandingPagePreference | null | undefined,
  currentPath?: string
) => {
  // Default fallback
  if (!preference || !preference.pages?.length) {
    return "/";
  }

  if (preference.randomize && preference.pages.length > 1) {
    // Filter out the current page from random selection (if provided)
    let availablePages = preference.pages;
    if (currentPath) {
      const currentKey = LANDING_PAGE_OPTIONS.find(
        (opt) => opt.path === currentPath
      )?.key;
      if (currentKey) {
        availablePages = preference.pages.filter((key) => key !== currentKey);
      }
    }

    // If all pages were filtered (shouldn't happen with 2+ pages), fall back to all pages
    if (availablePages.length === 0) {
      availablePages = preference.pages;
    }

    const randomIndex = Math.floor(Math.random() * availablePages.length);
    return getLandingPagePath(availablePages[randomIndex]);
  }

  return getLandingPagePath(preference.pages[0]);
};

/**
 * Migrate navigation preferences to include any new items
 * @param {Array} savedPreferences - User's saved nav preferences
 * @returns {Array} Migrated preferences with all current nav items
 */
interface NavPreference {
  id: string;
  enabled: boolean;
  order: number;
}

export const migrateNavPreferences = (savedPreferences: NavPreference[]) => {
  let prefs = savedPreferences;

  // If no preferences exist, create defaults (all enabled, in order)
  if (!prefs || prefs.length === 0) {
    return NAV_DEFINITIONS.map((def, idx) => ({
      id: def.key,
      enabled: true,
      order: idx,
    }));
  }

  // Find any new nav items that don't exist in saved preferences
  const existingIds = new Set(prefs.map((p: NavPreference) => p.id));
  const missingNavItems = NAV_DEFINITIONS.filter(
    (def) => !existingIds.has(def.key)
  );

  // Insert new nav items at their proper position from NAV_DEFINITIONS
  if (missingNavItems.length > 0) {
    // Create a map of existing prefs for quick lookup
    const prefsMap = new Map(prefs.map((p: NavPreference) => [p.id, p]));

    // Rebuild prefs array in NAV_DEFINITIONS order
    prefs = NAV_DEFINITIONS.map((def, definitionIndex) => {
      const existing = prefsMap.get(def.key);
      if (existing) {
        // Keep existing preference
        return existing;
      } else {
        // Add new item at its proper position, enabled by default
        return {
          id: def.key,
          enabled: true,
          order: definitionIndex,
        };
      }
    });
  }

  // Re-normalize order values (ensure sequential 0, 1, 2, ...)
  prefs.sort((a: NavPreference, b: NavPreference) => a.order - b.order);
  prefs = prefs.map((pref: NavPreference, idx: number) => ({
    ...pref,
    order: idx,
  }));

  return prefs;
};

/**
 * Get navigation definition by key
 * @param {string} key - Navigation item key
 * @returns {Object|undefined} Navigation definition
 */
export const getNavDefinition = (key: string) => {
  return NAV_DEFINITIONS.find((def) => def.key === key);
};

/**
 * Get ordered and filtered nav items based on user preferences
 * @param {Array} preferences - User's nav preferences
 * @returns {Array} Ordered array of enabled nav items
 */
export const getOrderedNavItems = (
  preferences: NavPreference[],
  hiddenSections: readonly ManagedSection[] = [],
  sectionOrder: readonly ManagedSection[] = []
) => {
  const visible = NAV_DEFINITIONS.filter(
    (item) => !isHiddenSectionPath(item.path, hiddenSections)
  );
  const byKey = new Map(visible.map((item) => [item.key, item]));
  const enabledKeys = preferences?.length
    ? [...preferences]
        .sort((a, b) => a.order - b.order)
        .filter((pref) => pref.enabled)
        .map((pref) => pref.id)
    : visible.map((item) => item.key);
  const enabled = new Set(enabledKeys);
  return [...new Set([...sectionOrder, ...enabledKeys])]
    .filter((key) => enabled.has(key))
    .flatMap((key) => byKey.get(key) ?? []);
};

/** The sidebar's and menus' items, by the name they show. */
export type NavKey =
  | "Home"
  | "Scenes"
  | "Recommended"
  | "Performers"
  | "Studios"
  | "Tags"
  | "Collections"
  | "Galleries"
  | "Images"
  | "Playlists"
  | "Clips"
  | "Watch History"
  | "Settings";

/**
 * The first path segment of every route, with the item that shows it. A list
 * page and its detail page share the item (`/performers` and `/performer/3`).
 */
const NAV_KEY_BY_SEGMENT: Record<string, NavKey> = {
  scenes: "Scenes",
  scene: "Scenes",
  recommended: "Recommended",
  performers: "Performers",
  performer: "Performers",
  studios: "Studios",
  studio: "Studios",
  tags: "Tags",
  tag: "Tags",
  collections: "Collections",
  collection: "Collections",
  galleries: "Galleries",
  gallery: "Galleries",
  images: "Images",
  playlists: "Playlists",
  playlist: "Playlists",
  clips: "Clips",
  "watch-history": "Watch History",
  settings: "Settings",
};

/** The item a path belongs to, or null for a page no item stands for. */
export const getNavKeyForPath = (pathname: string): NavKey | null => {
  if (pathname === "/") return "Home";
  const segment = pathname.split("/")[1] ?? "";
  return NAV_KEY_BY_SEGMENT[segment] ?? null;
};

export const isHiddenSectionPath = (
  pathname: string,
  hiddenSections: readonly ManagedSection[] = []
): boolean => {
  const section = getNavKeyForPath(pathname.toLowerCase());
  return hiddenSections.some((key) => getNavDefinition(key)?.name === section);
};

/** The page whose shortcuts Help shows. */
export type HelpPage =
  | "scene"
  | "scenes"
  | "performer"
  | "performers"
  | "studio"
  | "studios"
  | "tag"
  | "tags"
  | "gallery"
  | "galleries"
  | "group"
  | "groups"
  | "playlists"
  | "global";

const HELP_PAGE_BY_SEGMENT: Record<string, HelpPage> = {
  scene: "scene",
  scenes: "scenes",
  performer: "performer",
  performers: "performers",
  studio: "studio",
  studios: "studios",
  tag: "tag",
  tags: "tags",
  gallery: "gallery",
  galleries: "galleries",
  collection: "group",
  collections: "groups",
  playlists: "playlists",
};

/** The Help page for a path; the global shortcuts where it has none. */
export const getHelpPageForPath = (pathname: string): HelpPage => {
  const segment = pathname.split("/")[1] ?? "";
  return HELP_PAGE_BY_SEGMENT[segment] ?? "global";
};
