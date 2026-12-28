/**
 * The card display settings a default View also holds, and which of them were
 * saved over which View (`viewOverrides`). Apart from `presentationOf`, which
 * only the lists read: the root settings provider needs these.
 */
/** The card display settings a default View can hold too */
export const PRESENTATION_SETTINGS = [
  "defaultViewMode",
  "defaultPerPage",
  "defaultGridDensity",
  "defaultWallZoom",
] as const;

export type PresentationSetting = (typeof PRESENTATION_SETTINGS)[number];

export const isPresentationSetting = (
  key: string
): key is PresentationSetting =>
  (PRESENTATION_SETTINGS as readonly string[]).includes(key);

/** By setting, the default Views it was saved over */
export type ViewOverrides = Partial<Record<PresentationSetting, string[]>>;

/** Card display settings by entity type, as they are stored */
type StoredSettings = Record<string, Record<string, unknown>>;

const overridesOf = (settings: Record<string, unknown> | undefined) =>
  (settings?.viewOverrides ?? {}) as ViewOverrides;

/** The settings with one saved over the default Views of the moment */
export function withSettingOverViews(
  stored: StoredSettings,
  entityType: string,
  key: PresentationSetting,
  value: unknown,
  defaultViewIds: string[]
): StoredSettings {
  const own = stored[entityType];
  return {
    ...stored,
    [entityType]: {
      ...own,
      [key]: value,
      viewOverrides: { ...overridesOf(own), [key]: defaultViewIds },
    },
  };
}

/** The settings with none over this View; the same object when none was */
export function withoutViewOverride(
  stored: StoredSettings,
  viewId: string
): StoredSettings {
  const names = (own: Record<string, unknown>) =>
    Object.values(overridesOf(own)).some((ids) => ids.includes(viewId));
  if (!Object.values(stored).some(names)) return stored;
  return Object.fromEntries(
    Object.entries(stored).map(([entityType, own]) => [
      entityType,
      names(own)
        ? {
            ...own,
            viewOverrides: Object.fromEntries(
              Object.entries(overridesOf(own)).map(([key, ids]) => [
                key,
                ids.filter((id) => id !== viewId),
              ])
            ),
          }
        : own,
    ])
  );
}
