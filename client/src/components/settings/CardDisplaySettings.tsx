import { useState } from "react";
import {
  ENTITY_DISPLAY_CONFIG,
  SETTING_DESCRIPTIONS,
  SETTING_LABELS,
  getAvailableSettings,
  getEntityTypes,
} from "../../config/entityDisplayConfig";
import { useCardDisplaySettings } from "../../contexts/CardDisplaySettingsContext";
import { isPresentationSetting } from "../../utils/presentationDefaults";
import { showError, showSuccess } from "../../utils/toast";
import PresentationFields from "./PresentationFields";

interface ToggleProps {
  label: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  description?: string;
}

const Toggle = ({ label, checked, onChange, description }: ToggleProps) => (
  <label className="flex items-start gap-3 cursor-pointer">
    <input
      type="checkbox"
      checked={checked}
      onChange={(e) => onChange(e.target.checked)}
      className="mt-1 w-4 h-4 rounded"
      style={{
        accentColor: "var(--accent-primary)",
      }}
    />
    <div>
      <span style={{ color: "var(--text-primary)" }}>{label}</span>
      {description && (
        <p className="text-sm" style={{ color: "var(--text-muted)" }}>
          {description}
        </p>
      )}
    </div>
  </label>
);

interface EntitySettingsSectionProps {
  entityType: string;
}

const EntitySettingsSection = ({ entityType }: EntitySettingsSectionProps) => {
  const { getSettings, updateSettings } = useCardDisplaySettings();
  const settings = getSettings(entityType) as Record<string, string | boolean>;
  const availableSettings = getAvailableSettings(entityType) as string[];
  const handleChange = async (
    key: string,
    value: string | number | boolean
  ) => {
    try {
      await updateSettings(entityType, key, value);
      showSuccess("Setting saved");
    } catch {
      showError("Failed to save setting");
    }
  };

  return (
    <div className="space-y-3">
      <div className="space-y-2">
        <PresentationFields
          entityType={entityType}
          onChange={(key, value) => void handleChange(key, value)}
        />

        {/* Toggle settings */}
        {availableSettings
          .filter((key) => !isPresentationSetting(key))
          .map((settingKey: string) => (
            <Toggle
              key={settingKey}
              label={
                (SETTING_LABELS as Record<string, string>)[settingKey] ??
                settingKey
              }
              checked={settings[settingKey] as boolean}
              onChange={(v) => void handleChange(settingKey, v)}
              description={
                (SETTING_DESCRIPTIONS as Record<string, string>)[settingKey]
              }
            />
          ))}
      </div>
    </div>
  );
};

const CardDisplaySettings = () => {
  const [expandedEntity, setExpandedEntity] = useState<string | null>("scene");
  const entityTypes = getEntityTypes();

  return (
    <div>
      <h3
        className="text-lg font-semibold mb-4"
        style={{ color: "var(--text-primary)" }}
      >
        Card Display
      </h3>
      <p className="text-sm mb-4" style={{ color: "var(--text-muted)" }}>
        Control what information appears on entity cards and detail pages.
      </p>

      {/* Accordion-style entity sections */}
      <div className="space-y-2">
        {entityTypes.map((entityType) => {
          const config = (
            ENTITY_DISPLAY_CONFIG as Record<string, { label: string }>
          )[entityType];
          if (!config) return null;
          return (
            <div
              key={entityType}
              className="rounded-lg border"
              style={{
                backgroundColor: "var(--bg-secondary)",
                borderColor: "var(--border-color)",
              }}
            >
              <button
                onClick={() =>
                  setExpandedEntity(
                    expandedEntity === entityType ? null : entityType
                  )
                }
                className="w-full px-4 py-3 flex justify-between items-center"
                style={{ color: "var(--text-primary)" }}
              >
                <span className="font-medium">{config.label}</span>
                <span>{expandedEntity === entityType ? "−" : "+"}</span>
              </button>
              {expandedEntity === entityType && (
                <div className="px-4 pb-4">
                  <EntitySettingsSection entityType={entityType} />
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
};

export default CardDisplaySettings;
