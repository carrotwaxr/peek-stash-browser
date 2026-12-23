// server/types/api/customTheme.ts
/**
 * Custom Theme API Types
 *
 * Request and response types for /api/custom-themes/* endpoints.
 */
import type {
  ServerDefaultTheme,
  ThemeConfig,
} from "@peek/shared-types/themes.js";
import type { JsonValue } from "@prisma/client/runtime/library";

// =============================================================================
// COMMON TYPES
// =============================================================================

export type { ThemeConfig };

/**
 * Custom theme data structure
 */
export interface CustomThemeData {
  id: number;
  name: string;
  config: JsonValue;
  createdAt: Date;
  updatedAt: Date;
}

// =============================================================================
// GET USER CUSTOM THEMES
// =============================================================================

/**
 * GET /api/custom-themes
 * Get all custom themes for current user
 */
export interface GetUserCustomThemesResponse {
  themes: CustomThemeData[];
}

// =============================================================================
// GET CUSTOM THEME
// =============================================================================

/**
 * GET /api/custom-themes/:id
 * Get single custom theme
 */
export interface GetCustomThemeParams extends Record<string, string> {
  id: string;
}

export interface GetCustomThemeResponse {
  theme: CustomThemeData & { userId: number };
}

// =============================================================================
// CREATE CUSTOM THEME
// =============================================================================

/**
 * POST /api/custom-themes
 * Create new custom theme
 */
export interface CreateCustomThemeRequest {
  name: string;
  config: ThemeConfig;
}

export interface CreateCustomThemeResponse {
  theme: CustomThemeData & { userId: number };
}

// =============================================================================
// UPDATE CUSTOM THEME
// =============================================================================

/**
 * PUT /api/custom-themes/:id
 * Update custom theme
 */
export interface UpdateCustomThemeParams extends Record<string, string> {
  id: string;
}

export interface UpdateCustomThemeRequest {
  name?: string;
  config?: ThemeConfig;
}

export interface UpdateCustomThemeResponse {
  theme: CustomThemeData & { userId: number };
}

// =============================================================================
// DELETE CUSTOM THEME
// =============================================================================

/**
 * DELETE /api/custom-themes/:id
 * Delete custom theme
 */
export interface DeleteCustomThemeParams extends Record<string, string> {
  id: string;
}

export interface DeleteCustomThemeResponse {
  success: true;
}

// =============================================================================
// DUPLICATE CUSTOM THEME
// =============================================================================

/**
 * POST /api/custom-themes/:id/duplicate
 * Duplicate custom theme
 */
export interface DuplicateCustomThemeParams extends Record<string, string> {
  id: string;
}

export interface DuplicateCustomThemeResponse {
  theme: CustomThemeData & { userId: number };
}

// =============================================================================
// SERVER DEFAULT THEME
// =============================================================================

/**
 * PUT /api/themes/default
 * Set the theme of every user who chose none (admin only)
 */
export interface UpdateServerDefaultThemeRequest {
  /** A built-in key or the admin's own `custom-<id>`; null is peek */
  theme: string | null;
}

export interface UpdateServerDefaultThemeResponse {
  serverDefaultTheme: ServerDefaultTheme;
}
