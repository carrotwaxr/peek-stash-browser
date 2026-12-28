/**
 * How a list opens when its address does not say: its view, page size and
 * zoom. Two places set it, the user's card display settings (the cog's
 * "Default view mode") and the default View, and the later choice wins: the
 * View, unless the setting was saved while that View was the default
 * (`viewOverrides` names it), until the View is saved again or set as default.
 */
import type { SavedPreset } from "../api/hooks/usePresets";
import type { PresentationSetting, ViewOverrides } from "./viewOverrides";

/** The per page sizes offered by name; any other is a custom one */
export const PER_PAGE_PRESETS: readonly number[] = [12, 24, 48, 96, 120];

export interface Presentation {
  perPage: number;
  viewMode: string;
  zoomLevel: string;
  gridDensity: string;
}

const positive = (value: unknown): number | null =>
  typeof value === "number" && value > 0 ? value : null;

const nonEmpty = (value: unknown): string | null =>
  typeof value === "string" && value !== "" ? value : null;

/** What a list shows for each field its address does not name */
export function presentationOf(
  defaults: Presentation & { viewOverrides?: ViewOverrides | undefined },
  defaultViewPreset: SavedPreset | null,
  viewModes: readonly string[]
): Presentation {
  const fromView = (setting: PresentationSetting): SavedPreset | null =>
    defaultViewPreset !== null &&
    defaults.viewOverrides?.[setting]?.includes(defaultViewPreset.id)
      ? null
      : defaultViewPreset;
  const viewMode = nonEmpty(fromView("defaultViewMode")?.viewMode);
  // A saved default view the page lacks (Wall on Performers) opens its first
  const ownViewMode = viewModes.includes(defaults.viewMode)
    ? defaults.viewMode
    : (viewModes[0] ?? defaults.viewMode);
  return {
    perPage: positive(fromView("defaultPerPage")?.perPage) ?? defaults.perPage,
    viewMode:
      viewMode !== null && viewModes.includes(viewMode)
        ? viewMode
        : ownViewMode,
    zoomLevel:
      nonEmpty(fromView("defaultWallZoom")?.zoomLevel) ?? defaults.zoomLevel,
    gridDensity:
      nonEmpty(fromView("defaultGridDensity")?.gridDensity) ??
      defaults.gridDensity,
  };
}
