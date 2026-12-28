import { useId } from "react";
import {
  SETTING_LABELS,
  getAvailableSettings,
  getViewModes,
} from "../../config/entityDisplayConfig";
import { useEntityPresentation } from "../../hooks/useListOptions";
import { PER_PAGE_PRESETS } from "../../utils/presentationDefaults";
import type { PresentationSetting } from "../../utils/viewOverrides";
import ZoomSlider from "../ui/ZoomSlider";

interface Option {
  value: string;
  label: string;
}

interface SelectProps {
  label: string;
  value: string;
  options: Option[];
  onChange: (value: string) => void;
  compact: boolean;
}

const Select = ({ label, value, options, onChange, compact }: SelectProps) => {
  const id = useId();
  return (
    <div className={compact ? "" : "flex items-center justify-between gap-3"}>
      <label
        htmlFor={id}
        className={compact ? "block text-xs font-medium mb-1" : ""}
        style={{
          color: compact ? "var(--text-secondary)" : "var(--text-primary)",
        }}
      >
        {label}
      </label>
      <select
        id={id}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className={
          compact
            ? "w-full px-2 py-1.5 rounded text-sm"
            : "px-3 py-1.5 rounded border"
        }
        style={{
          backgroundColor: compact
            ? "var(--bg-secondary)"
            : "var(--bg-primary)",
          border: "1px solid var(--border-color)",
          color: "var(--text-primary)",
        }}
      >
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    </div>
  );
};

interface Props {
  entityType: string;
  /** The list's View context (a detail tab's own); the entity's by default */
  context?: string | undefined;
  /** The page size on screen, offered beside the usual ones */
  currentPerPage?: number | undefined;
  onChange: (key: PresentationSetting, value: string | number) => void;
  /** The cog's narrow popover: labels above their controls */
  compact?: boolean;
}

/**
 * How a type's pages open: the view, the page size, and the density of a
 * grid or a wall. Each control shows what the page opens with now, the
 * default View's value while that one decides, so choosing the other is
 * always a change.
 */
const PresentationFields = ({
  entityType,
  context,
  currentPerPage,
  onChange,
  compact = false,
}: Props) => {
  const { viewMode, perPage, gridDensity, zoomLevel } = useEntityPresentation(
    entityType,
    context
  );
  const available = getAvailableSettings(entityType) as string[];
  const viewModes = getViewModes(entityType) as { id: string; label: string }[];
  const sizes = [
    ...new Set([...PER_PAGE_PRESETS, perPage, currentPerPage ?? perPage]),
  ].sort((a, b) => a - b);
  const density: PresentationSetting | null =
    viewMode === "wall" && available.includes("defaultWallZoom")
      ? "defaultWallZoom"
      : viewMode === "grid"
        ? "defaultGridDensity"
        : null;

  return (
    <>
      {available.includes("defaultViewMode") && (
        <Select
          label={SETTING_LABELS.defaultViewMode}
          value={viewMode}
          options={viewModes.map(({ id, label }) => ({ value: id, label }))}
          onChange={(value) => onChange("defaultViewMode", value)}
          compact={compact}
        />
      )}
      <Select
        label={SETTING_LABELS.defaultPerPage}
        value={String(perPage)}
        options={sizes.map((size) => ({
          value: String(size),
          label: String(size),
        }))}
        onChange={(value) => onChange("defaultPerPage", Number(value))}
        compact={compact}
      />
      {density && (
        <div
          className={compact ? "" : "flex items-center justify-between gap-3"}
        >
          <span
            className={compact ? "block text-xs font-medium mb-1" : ""}
            style={{
              color: compact ? "var(--text-secondary)" : "var(--text-primary)",
            }}
          >
            {SETTING_LABELS[density]}
          </span>
          <ZoomSlider
            value={density === "defaultGridDensity" ? gridDensity : zoomLevel}
            onChange={(value) => onChange(density, value)}
          />
        </div>
      )}
    </>
  );
};

export default PresentationFields;
