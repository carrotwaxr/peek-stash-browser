import type { GetFilterPresetsResponse } from "@peek/shared-types";
import { presetArtifactType } from "@peek/shared-types/presetContexts.js";
import { type QueryClient, useQuery } from "@tanstack/react-query";
import {
  defaultPresetsQueryOptions,
  presetsQueryOptions,
} from "../presetQueries";
import { queryKeys } from "../queryKeys";

export { defaultPresetsQueryOptions, presetsQueryOptions };

/** A saved preset as the list pages read it. */
export interface SavedPreset {
  id: string;
  name: string;
  filters: Record<string, unknown>;
  sort: string;
  direction: string;
  viewMode?: string;
  zoomLevel?: string;
  gridDensity?: string;
  tableColumns?: Record<string, unknown> | null;
  perPage?: number | null;
}

/** The presets a list context offers; scene grid contexts use the scene presets. */
export function presetsForContext(
  response: GetFilterPresetsResponse | undefined,
  context: string
): SavedPreset[] {
  const artifactType = presetArtifactType(context);
  return (response?.presets[artifactType] ?? []) as unknown as SavedPreset[];
}

export function useFilterPresets() {
  return useQuery(presetsQueryOptions);
}

export function useDefaultPresets() {
  return useQuery(defaultPresetsQueryOptions);
}

/** Refetch both preset queries after a save, delete or default change. */
export function invalidatePresets(queryClient: QueryClient) {
  return Promise.all([
    queryClient.invalidateQueries({ queryKey: queryKeys.user.filterPresets() }),
    queryClient.invalidateQueries({
      queryKey: queryKeys.user.defaultPresets(),
    }),
  ]);
}
