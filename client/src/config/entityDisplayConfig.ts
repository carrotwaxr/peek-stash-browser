/**
 * Shared configuration for entity display settings.
 * Used by CardDisplaySettingsContext, CardDisplaySettings UI, and page components.
 * Single source of truth for settings per entity type; each type's view modes
 * are the ones its list page renders (`LIST_VIEW_MODES`).
 */
import { viewModeSettingOptions } from "../components/list/listViewModes";

/** What every type but clips starts from */
const COMMON = {
  defaultViewMode: "grid",
  defaultPerPage: 24,
  defaultGridDensity: "medium",
  defaultWallZoom: "medium",
  showDescriptionOnCard: true,
  showDescriptionOnDetail: true,
  showRelationshipIndicators: true,
  showRating: true,
  showFavorite: true,
  showOCounter: true,
  showMenu: true,
};
/** The types whose cards have a studio and a date line */
const WITH_SUBTITLE = { ...COMMON, showStudio: true, showDate: true };

/**
 * The order the settings show in: how the page opens, subtitle parts,
 * descriptions, indicators, rating row controls
 */
const SETTING_ORDER = [
  "defaultViewMode",
  "defaultPerPage",
  "defaultGridDensity",
  "defaultWallZoom",
  "showSceneTitle",
  "showStudio",
  "showDate",
  "showCodeOnCard",
  "showDescriptionOnCard",
  "showDescriptionOnDetail",
  "showRelationshipIndicators",
  "showRating",
  "showFavorite",
  "showOCounter",
  "showMenu",
];

/** A type's config: it offers every setting it has a default for */
const entity = <T extends Record<string, unknown>>(
  type: Parameters<typeof viewModeSettingOptions>[0],
  label: string,
  defaultSettings: T,
  hidden?: string
) => ({
  label,
  viewModes: viewModeSettingOptions(type),
  defaultSettings,
  availableSettings: SETTING_ORDER.filter(
    (key) => key in defaultSettings && key !== hidden
  ),
});

export const ENTITY_DISPLAY_CONFIG = {
  scene: entity("scene", "Scene", { ...WITH_SUBTITLE, showCodeOnCard: true }),
  gallery: entity("gallery", "Gallery", WITH_SUBTITLE),
  image: entity("image", "Image", WITH_SUBTITLE),
  performer: entity("performer", "Performer", COMMON),
  studio: entity("studio", "Studio", COMMON),
  tag: entity("tag", "Tag", COMMON),
  group: entity("group", "Group", WITH_SUBTITLE),
  clip: entity(
    "clip",
    "Clip",
    {
      defaultViewMode: "grid",
      defaultPerPage: 24,
      defaultGridDensity: "medium",
      showSceneTitle: false,
      showStudio: false,
      showDate: false,
      showRelationshipIndicators: true,
      showRating: false,
      showFavorite: false,
      showOCounter: false,
      showMenu: false,
    },
    // Clips always open in the grid
    "defaultViewMode"
  ),
};

/**
 * Get list of entity types in display order
 */
export const getEntityTypes = () => Object.keys(ENTITY_DISPLAY_CONFIG);

/**
 * Get default settings for an entity type
 */
export const getDefaultSettings = (entityType: string) => {
  return (
    (ENTITY_DISPLAY_CONFIG as Record<string, Record<string, unknown>>)[
      entityType
    ]?.defaultSettings || {}
  );
};

/**
 * Get available view modes for an entity type
 */
export const getViewModes = (entityType: string) => {
  return (
    (ENTITY_DISPLAY_CONFIG as Record<string, Record<string, unknown>>)[
      entityType
    ]?.viewModes || [{ id: "grid", label: "Grid" }]
  );
};

/**
 * Get available settings for an entity type (for UI rendering)
 */
export const getAvailableSettings = (entityType: string) => {
  return (
    (ENTITY_DISPLAY_CONFIG as Record<string, Record<string, unknown>>)[
      entityType
    ]?.availableSettings || []
  );
};

/**
 * Setting labels for UI display
 */
export const SETTING_LABELS = {
  defaultViewMode: "Default view mode",
  defaultPerPage: "Default per page",
  defaultGridDensity: "Default grid density",
  defaultWallZoom: "Default wall size",
  showCodeOnCard: "Show studio code on cards",
  showSceneTitle: "Show scene title",
  showStudio: "Show studio name",
  showDate: "Show date",
  showDescriptionOnCard: "Show description on cards",
  showDescriptionOnDetail: "Show description on detail page",
  showRelationshipIndicators: "Show relationship indicators",
  showRating: "Show rating",
  showFavorite: "Show favorite",
  showOCounter: "Show O counter",
  showMenu: "Show menu",
};

/**
 * Setting descriptions for UI display
 */
export const SETTING_DESCRIPTIONS = {
  showCodeOnCard: "Display scene codes (e.g., JAV codes) in card subtitles",
  showSceneTitle: "Display parent scene title in card subtitles",
  showStudio: "Display studio name in card subtitles",
  showDate: "Display date in card subtitles",
  showRelationshipIndicators: "Display count badges for performers, tags, etc.",
};
