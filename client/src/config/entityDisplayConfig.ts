/**
 * Shared configuration for entity display settings.
 * Used by CardDisplaySettingsContext, CardDisplaySettings UI, and page components.
 * Single source of truth for settings per entity type; each type's view modes
 * are the ones its list page renders (`LIST_VIEW_MODES`).
 */
import { viewModeSettingOptions } from "../components/list/listViewModes";

export const ENTITY_DISPLAY_CONFIG = {
  scene: {
    label: "Scene",
    viewModes: viewModeSettingOptions("scene"),
    defaultSettings: {
      defaultViewMode: "grid",
      defaultPerPage: 24,
      defaultGridDensity: "medium",
      defaultWallZoom: "medium",
      showDescriptionOnCard: true,
      showDescriptionOnDetail: true,
      showCodeOnCard: true,
      showStudio: true,
      showDate: true,
      showRelationshipIndicators: true,
      showRating: true,
      showFavorite: true,
      showOCounter: true,
      showMenu: true,
    },
    // Order: View mode, subtitle parts, descriptions, indicators, rating row controls
    availableSettings: [
      "defaultViewMode",
      "defaultPerPage",
      "defaultGridDensity",
      "defaultWallZoom",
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
    ],
  },
  gallery: {
    label: "Gallery",
    viewModes: viewModeSettingOptions("gallery"),
    defaultSettings: {
      defaultViewMode: "grid",
      defaultPerPage: 24,
      defaultGridDensity: "medium",
      defaultWallZoom: "medium",
      showDescriptionOnCard: true,
      showDescriptionOnDetail: true,
      showStudio: true,
      showDate: true,
      showRelationshipIndicators: true,
      showRating: true,
      showFavorite: true,
      showOCounter: true,
      showMenu: true,
    },
    // Order: View mode, subtitle parts, descriptions, indicators, rating row controls
    availableSettings: [
      "defaultViewMode",
      "defaultPerPage",
      "defaultGridDensity",
      "defaultWallZoom",
      "showStudio",
      "showDate",
      "showDescriptionOnCard",
      "showDescriptionOnDetail",
      "showRelationshipIndicators",
      "showRating",
      "showFavorite",
      "showOCounter",
      "showMenu",
    ],
  },
  image: {
    label: "Image",
    viewModes: viewModeSettingOptions("image"),
    defaultSettings: {
      defaultViewMode: "grid",
      defaultPerPage: 24,
      defaultGridDensity: "medium",
      defaultWallZoom: "medium",
      showDescriptionOnCard: true,
      showDescriptionOnDetail: true,
      showStudio: true,
      showDate: true,
      showRelationshipIndicators: true,
      showRating: true,
      showFavorite: true,
      showOCounter: true,
      showMenu: true,
    },
    // Order: View mode, subtitle parts, descriptions, indicators, rating row controls
    availableSettings: [
      "defaultViewMode",
      "defaultPerPage",
      "defaultGridDensity",
      "defaultWallZoom",
      "showStudio",
      "showDate",
      "showDescriptionOnCard",
      "showDescriptionOnDetail",
      "showRelationshipIndicators",
      "showRating",
      "showFavorite",
      "showOCounter",
      "showMenu",
    ],
  },
  performer: {
    label: "Performer",
    viewModes: viewModeSettingOptions("performer"),
    defaultSettings: {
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
    },
    availableSettings: [
      "defaultViewMode",
      "defaultPerPage",
      "defaultGridDensity",
      "defaultWallZoom",
      "showDescriptionOnCard",
      "showDescriptionOnDetail",
      "showRelationshipIndicators",
      "showRating",
      "showFavorite",
      "showOCounter",
      "showMenu",
    ],
  },
  studio: {
    label: "Studio",
    viewModes: viewModeSettingOptions("studio"),
    defaultSettings: {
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
    },
    availableSettings: [
      "defaultViewMode",
      "defaultPerPage",
      "defaultGridDensity",
      "defaultWallZoom",
      "showDescriptionOnCard",
      "showDescriptionOnDetail",
      "showRelationshipIndicators",
      "showRating",
      "showFavorite",
      "showOCounter",
      "showMenu",
    ],
  },
  tag: {
    label: "Tag",
    viewModes: viewModeSettingOptions("tag"),
    defaultSettings: {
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
    },
    availableSettings: [
      "defaultViewMode",
      "defaultPerPage",
      "defaultGridDensity",
      "defaultWallZoom",
      "showDescriptionOnCard",
      "showDescriptionOnDetail",
      "showRelationshipIndicators",
      "showRating",
      "showFavorite",
      "showOCounter",
      "showMenu",
    ],
  },
  group: {
    label: "Group",
    viewModes: viewModeSettingOptions("group"),
    defaultSettings: {
      defaultViewMode: "grid",
      defaultPerPage: 24,
      defaultGridDensity: "medium",
      defaultWallZoom: "medium",
      showDescriptionOnCard: true,
      showDescriptionOnDetail: true,
      showStudio: true,
      showDate: true,
      showRelationshipIndicators: true,
      showRating: true,
      showFavorite: true,
      showOCounter: true,
      showMenu: true,
    },
    availableSettings: [
      "defaultViewMode",
      "defaultPerPage",
      "defaultGridDensity",
      "defaultWallZoom",
      "showStudio",
      "showDate",
      "showDescriptionOnCard",
      "showDescriptionOnDetail",
      "showRelationshipIndicators",
      "showRating",
      "showFavorite",
      "showOCounter",
      "showMenu",
    ],
  },
  clip: {
    label: "Clip",
    viewModes: viewModeSettingOptions("clip"),
    defaultSettings: {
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
    availableSettings: [
      "defaultPerPage",
      "defaultGridDensity",
      "showSceneTitle",
      "showStudio",
      "showDate",
      "showRelationshipIndicators",
      "showRating",
      "showFavorite",
      "showOCounter",
      "showMenu",
    ],
  },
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
