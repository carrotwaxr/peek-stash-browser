import { useState } from "react";
import type {
  GetUserSettingsResponse,
  ServerDefaultTheme,
} from "@peek/shared-types";
import { useQueryClient } from "@tanstack/react-query";
import { apiPut } from "../../api";
import { getErrorMessage } from "../../api/client";
import { queryKeys } from "../../api/queryKeys";
import { useTheme } from "../../themes/useTheme";
import { showError, showSuccess } from "../../utils/toast";
import { Paper } from "../ui/index";

/** The theme of every user who has not chosen one (admin only) */
const DefaultThemeSection = () => {
  const { availableThemes, chosenTheme, serverDefault } = useTheme();
  const queryClient = useQueryClient();
  const [saving, setSaving] = useState(false);

  const handleChange = async (e: React.ChangeEvent<HTMLSelectElement>) => {
    setSaving(true);
    try {
      const { serverDefaultTheme } = await apiPut<{
        serverDefaultTheme: ServerDefaultTheme;
      }>("/themes/default", { theme: e.target.value });
      queryClient.setQueryData<GetUserSettingsResponse>(
        queryKeys.user.settings(),
        (old) => old && { settings: { ...old.settings, serverDefaultTheme } }
      );
      showSuccess("Default theme updated");
    } catch (err) {
      showError(getErrorMessage(err, "Failed to update the default theme"));
    } finally {
      setSaving(false);
    }
  };

  // Another admin's custom theme is not in this admin's list
  const listed = availableThemes.some(({ key }) => key === serverDefault.key);

  return (
    <Paper className="mb-6">
      <Paper.Header
        title="Default Theme"
        subtitle="What users see until they choose a theme of their own"
      />
      <Paper.Body>
        <label
          htmlFor="defaultTheme"
          className="block text-sm font-medium mb-2"
          style={{ color: "var(--text-secondary)" }}
        >
          Theme
        </label>
        <select
          id="defaultTheme"
          value={serverDefault.key}
          onChange={(e) => void handleChange(e)}
          disabled={saving || chosenTheme === undefined}
          className="w-full px-4 py-2 rounded-lg"
          style={{
            backgroundColor: "var(--bg-secondary)",
            border: "1px solid var(--border-color)",
            color: "var(--text-primary)",
          }}
        >
          {!listed && (
            <option value={serverDefault.key}>
              {serverDefault.name} (another admin&apos;s theme)
            </option>
          )}
          {availableThemes.map(({ key, name, isCustom }) => (
            <option key={key} value={key}>
              {isCustom ? `${name} (custom)` : name}
            </option>
          ))}
        </select>
        <p className="text-sm mt-1" style={{ color: "var(--text-muted)" }}>
          Users see a change the next time they load Peek. With one of your
          custom themes, your later edits to it reach them too.
        </p>
      </Paper.Body>
    </Paper>
  );
};

export default DefaultThemeSection;
