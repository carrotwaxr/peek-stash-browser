/**
 * The preset queries alone: the root providers read them, so nothing here
 * pulls the preset contexts and their labels into the entry chunk
 */
import type {
  GetDefaultFilterPresetsResponse,
  GetFilterPresetsResponse,
} from "@peek/shared-types";
import { queryOptions } from "@tanstack/react-query";
import { apiGet } from ".";
import { queryKeys } from "./queryKeys";

/**
 * The user's saved filter presets and default-preset ids: one request each per
 * session, shared by every list page and its Load Preset menu. A save, delete
 * or default change calls `invalidatePresets`; sign-out clears the cache.
 */
export const presetsQueryOptions = queryOptions({
  queryKey: queryKeys.user.filterPresets(),
  queryFn: () => apiGet<GetFilterPresetsResponse>("/user/filter-presets"),
  staleTime: Infinity,
});

export const defaultPresetsQueryOptions = queryOptions({
  queryKey: queryKeys.user.defaultPresets(),
  queryFn: () =>
    apiGet<GetDefaultFilterPresetsResponse>("/user/default-presets"),
  staleTime: Infinity,
});
