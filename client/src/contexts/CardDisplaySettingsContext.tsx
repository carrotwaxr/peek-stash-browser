/* eslint-disable react-refresh/only-export-components */
import React, { createContext, useCallback, useContext } from "react";
import type { GetUserSettingsResponse } from "@peek/shared-types";
import { useQueryClient } from "@tanstack/react-query";
import { defaultPresetsQueryOptions } from "../api/hooks/usePresets";
import {
  useUpdateUserSettings,
  useUserSettings,
} from "../api/hooks/useUserSettings";
import { queryKeys } from "../api/queryKeys";
import { getDefaultSettings } from "../config/entityDisplayConfig";
import { useAuth } from "../hooks/useAuth";
import {
  isPresentationSetting,
  withSettingOverViews,
  withoutViewOverride,
} from "../utils/presentationDefaults";

export interface CardDisplaySettingsContextValue {
  getSettings: (entityType: string) => Record<string, unknown>;
  updateSettings: (
    entityType: string,
    key: string,
    value: unknown
  ) => Promise<void>;
  /**
   * The View decides how its page opens again, over any setting saved since
   * it became the default: it was just saved, or set as default
   */
  followView: (viewId: string) => Promise<void>;
  isLoading: boolean;
}

/** Exported for tests, which provide a stub value */
export const CardDisplaySettingsContext =
  createContext<CardDisplaySettingsContextValue | null>(null);

type CardDisplaySettingsMap = Record<string, Record<string, unknown>>;

const NO_SETTINGS: CardDisplaySettingsMap = {};

/** The stored options by entity type (the wire type is a loose record) */
const optionsOf = (
  stored: GetUserSettingsResponse | undefined
): CardDisplaySettingsMap =>
  (stored?.settings.cardDisplaySettings as CardDisplaySettingsMap | null) ??
  NO_SETTINGS;

/**
 * The card display options, read from the one settings query: a change
 * shows in every card at once, and a refused save puts the server's options
 * back (`useUpdateUserSettings`).
 */
export const CardDisplaySettingsProvider = ({
  children,
}: {
  children: React.ReactNode;
}) => {
  const { isAuthenticated, isLoading: authLoading } = useAuth();
  const queryClient = useQueryClient();
  const { data, isPending } = useUserSettings();
  const { mutateAsync } = useUpdateUserSettings();

  const settings = isAuthenticated ? optionsOf(data) : NO_SETTINGS;
  const isLoading = authLoading || (isAuthenticated && isPending);

  // Get settings for a specific entity type (with defaults from shared config)
  const getSettings = useCallback(
    (entityType: string) => {
      const defaults = getDefaultSettings(entityType);
      const entitySettings = settings[entityType] ?? {};
      return { ...defaults, ...entitySettings };
    },
    [settings]
  );

  // Saves what `change` makes of the stored map, read from the cache at call
  // time, so two quick changes to different cards both stay
  const save = useCallback(
    async (
      change: (current: CardDisplaySettingsMap) => CardDisplaySettingsMap
    ) => {
      const stored = queryClient.getQueryData<GetUserSettingsResponse>(
        queryKeys.user.settings()
      );
      // Saving over settings that never loaded would replace the stored ones
      if (!stored) throw new Error("Your settings have not loaded yet");
      const current = optionsOf(stored);
      const next = change(current);
      if (next === current) return;
      try {
        await mutateAsync({ cardDisplaySettings: next });
      } catch (error) {
        console.error("Failed to save card display settings:", error);
        throw error;
      }
    },
    [queryClient, mutateAsync]
  );

  const updateSettings = useCallback(
    async (entityType: string, key: string, value: unknown) => {
      if (!isPresentationSetting(key)) {
        return save((current) => ({
          ...current,
          [entityType]: { ...(current[entityType] ?? {}), [key]: value },
        }));
      }
      // A default View may hold this too: the choice made last wins
      const { defaults } = await queryClient.ensureQueryData(
        defaultPresetsQueryOptions
      );
      const viewIds = Object.values(defaults).filter(
        (id): id is string => typeof id === "string"
      );
      return save((current) =>
        withSettingOverViews(current, entityType, key, value, viewIds)
      );
    },
    [queryClient, save]
  );

  const followView = useCallback(
    (viewId: string) => save((current) => withoutViewOverride(current, viewId)),
    [save]
  );

  return (
    <CardDisplaySettingsContext.Provider
      value={{ getSettings, updateSettings, followView, isLoading }}
    >
      {children}
    </CardDisplaySettingsContext.Provider>
  );
};

export const useCardDisplaySettings = () => {
  const context = useContext(CardDisplaySettingsContext);
  if (!context) {
    throw new Error(
      "useCardDisplaySettings must be used within CardDisplaySettingsProvider"
    );
  }
  return context;
};
