import { useState } from "react";
import { customThemeKey } from "@peek/shared-types/themes.js";
import { useQueryClient } from "@tanstack/react-query";
import { Copy, Pencil, Plus, Trash2, X } from "lucide-react";
import { apiDelete, apiPost, apiPut } from "../../api";
import { queryKeys } from "../../api/queryKeys";
import type { CustomTheme } from "../../themes/ThemeContext";
import type { ThemeConfig } from "../../themes/themes";
import { useTheme } from "../../themes/useTheme";
import { formatDate } from "../../utils/date";
import { showError, showSuccess } from "../../utils/toast";
import { Button, ConfirmDialog, Paper } from "../ui/index";
import CustomThemeEditor from "./CustomThemeEditor";

interface CustomThemeWithDates extends CustomTheme {
  createdAt?: string;
}

interface ThemeSaveData {
  name: string;
  config: ThemeConfig;
}

/** The body of a create or duplicate response (the fields read here) */
interface CustomThemeResponse {
  theme: CustomTheme;
}

/**
 * Custom theme management component
 */
const CustomThemeManager = () => {
  const {
    customThemes,
    refreshCustomThemes,
    chosenTheme,
    serverDefault,
    changeTheme,
  } = useTheme();
  const queryClient = useQueryClient();
  const [editingTheme, setEditingTheme] = useState<CustomThemeWithDates | null>(
    null
  );
  const [isCreating, setIsCreating] = useState(false);
  const [deleteConfirm, setDeleteConfirm] =
    useState<CustomThemeWithDates | null>(null);
  const [loading, setLoading] = useState(false);

  const handleCreate = () => {
    setIsCreating(true);
    setEditingTheme(null);
  };

  const handleEdit = (theme: CustomThemeWithDates) => {
    setEditingTheme(theme);
    setIsCreating(false);
  };

  const handleSaveNew = async (themeData: ThemeSaveData) => {
    try {
      setLoading(true);
      const data = await apiPost<CustomThemeResponse>(
        "/themes/custom",
        themeData
      );
      await refreshCustomThemes();
      showSuccess(`Theme "${themeData.name}" created successfully!`);
      setIsCreating(false);

      // Auto-select the new theme
      changeTheme(customThemeKey(data.theme.id));
    } catch (error) {
      showError((error as Error).message || "Failed to create theme");
    } finally {
      setLoading(false);
    }
  };

  const handleSaveEdit = async (themeData: ThemeSaveData) => {
    // The editor saves an edit only while a theme is being edited
    if (!editingTheme) return;
    try {
      setLoading(true);
      await apiPut(`/themes/custom/${editingTheme.id}`, themeData);
      await refreshCustomThemes();
      showSuccess(`Theme "${themeData.name}" updated successfully!`);
      setEditingTheme(null);
    } catch (error) {
      showError((error as Error).message || "Failed to update theme");
    } finally {
      setLoading(false);
    }
  };

  const handleDelete = async (theme: CustomThemeWithDates) => {
    try {
      setLoading(true);
      await apiDelete(`/themes/custom/${theme.id}`);
      // The server cleared it wherever it was chosen: read the settings again
      await queryClient.invalidateQueries({
        queryKey: queryKeys.user.settings(),
      });
      await refreshCustomThemes();
      showSuccess(`Theme "${theme.name}" deleted successfully!`);
      setDeleteConfirm(null);
    } catch (error) {
      showError((error as Error).message || "Failed to delete theme");
    } finally {
      setLoading(false);
    }
  };

  const handleDuplicate = async (theme: CustomThemeWithDates) => {
    try {
      setLoading(true);
      const data = await apiPost<CustomThemeResponse>(
        `/themes/custom/${theme.id}/duplicate`
      );
      await refreshCustomThemes();
      showSuccess(`Theme duplicated as "${data.theme.name}"!`);
    } catch (error) {
      showError((error as Error).message || "Failed to duplicate theme");
    } finally {
      setLoading(false);
    }
  };

  const handleCancel = () => {
    setIsCreating(false);
    setEditingTheme(null);
  };

  // Show editor if creating or editing
  if (isCreating || editingTheme) {
    return (
      <div>
        <div className="flex items-center justify-between mb-6">
          <h3
            className="text-xl font-semibold"
            style={{ color: "var(--text-primary)" }}
          >
            {isCreating || !editingTheme
              ? "Create Custom Theme"
              : `Edit "${editingTheme.name}"`}
          </h3>
          <Button variant="secondary" onClick={handleCancel} disabled={loading}>
            <X size={16} className="mr-2" />
            Cancel
          </Button>
        </div>
        <CustomThemeEditor
          theme={
            editingTheme as unknown as React.ComponentProps<
              typeof CustomThemeEditor
            >["theme"]
          }
          onSave={(themeData) =>
            void (isCreating ? handleSaveNew : handleSaveEdit)(themeData)
          }
          onCancel={handleCancel}
          isNew={isCreating}
        />
      </div>
    );
  }

  // Show theme list
  return (
    <div>
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4 mb-6">
        <div>
          <h3
            className="text-xl font-semibold mb-1"
            style={{ color: "var(--text-primary)" }}
          >
            Custom Themes
          </h3>
          <p className="text-sm" style={{ color: "var(--text-secondary)" }}>
            Create and manage your own custom themes
          </p>
        </div>
        <Button
          variant="primary"
          onClick={handleCreate}
          className="w-full md:w-auto"
        >
          <Plus size={16} className="mr-2" />
          Create Theme
        </Button>
      </div>

      {customThemes.length === 0 ? (
        <Paper>
          <Paper.Body>
            <div className="text-center py-12">
              <div className="text-4xl mb-4">🎨</div>
              <h4
                className="text-lg font-semibold mb-2"
                style={{ color: "var(--text-primary)" }}
              >
                No custom themes yet
              </h4>
              <p
                className="text-sm mb-6"
                style={{ color: "var(--text-secondary)" }}
              >
                Create your first custom theme to personalize your experience
              </p>
              <Button variant="primary" onClick={handleCreate}>
                <Plus size={16} className="mr-2" />
                Create Your First Theme
              </Button>
            </div>
          </Paper.Body>
        </Paper>
      ) : (
        <div className="space-y-3">
          {customThemes.map((theme) => {
            const themeWithDates = theme as CustomThemeWithDates;
            const isActive = chosenTheme === customThemeKey(theme.id);
            return (
              <Paper key={theme.id}>
                <Paper.Body>
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-4 flex-1">
                      {/* Color Preview */}
                      <div className="flex gap-1">
                        <div
                          className="w-8 h-8 rounded"
                          style={{
                            backgroundColor:
                              themeWithDates.config.accents?.primary,
                          }}
                          title="Primary Accent"
                        />
                        <div
                          className="w-8 h-8 rounded"
                          style={{
                            backgroundColor:
                              themeWithDates.config.accents?.secondary,
                          }}
                          title="Secondary Accent"
                        />
                      </div>

                      {/* Theme Info */}
                      <div className="flex-1">
                        <div className="flex items-center gap-2">
                          <h4
                            className="font-semibold"
                            style={{ color: "var(--text-primary)" }}
                          >
                            {theme.name}
                          </h4>
                          {isActive && (
                            <span
                              className="text-xs px-2 py-0.5 rounded-full"
                              style={{
                                backgroundColor: "var(--status-success-bg)",
                                color: "var(--status-success)",
                                border:
                                  "1px solid var(--status-success-border)",
                              }}
                            >
                              Active
                            </span>
                          )}
                        </div>
                        <p
                          className="text-sm"
                          style={{ color: "var(--text-secondary)" }}
                        >
                          {theme.config.mode === "dark" ? "Dark" : "Light"} mode
                          {" • "}
                          Created{" "}
                          {formatDate(
                            (theme as CustomThemeWithDates).createdAt
                          )}
                        </p>
                      </div>
                    </div>

                    {/* Actions */}
                    <div className="flex gap-2">
                      {!isActive && (
                        <Button
                          variant="secondary"
                          onClick={() => changeTheme(customThemeKey(theme.id))}
                          className="text-sm"
                        >
                          Use Theme
                        </Button>
                      )}
                      <Button
                        variant="secondary"
                        onClick={() => handleEdit(theme)}
                        disabled={loading}
                        className="p-2"
                        title="Edit"
                      >
                        <Pencil size={16} />
                      </Button>
                      <Button
                        variant="secondary"
                        onClick={() => void handleDuplicate(theme)}
                        disabled={loading}
                        className="p-2"
                        title="Duplicate"
                      >
                        <Copy size={16} />
                      </Button>
                      <Button
                        variant="destructive"
                        onClick={() => setDeleteConfirm(theme)}
                        disabled={loading}
                        className="p-2"
                        title="Delete"
                      >
                        <Trash2 size={16} />
                      </Button>
                    </div>
                  </div>
                </Paper.Body>
              </Paper>
            );
          })}
        </div>
      )}

      {/* Delete Confirmation Dialog */}
      {deleteConfirm && (
        <ConfirmDialog
          isOpen={true}
          title="Delete Custom Theme"
          message={`Are you sure you want to delete "${deleteConfirm.name}"?${
            serverDefault.key === customThemeKey(deleteConfirm.id)
              ? " It is the server default theme, which goes back to Peek."
              : ""
          } This action cannot be undone.`}
          confirmText="Delete"
          cancelText="Cancel"
          onConfirm={() => void handleDelete(deleteConfirm)}
          onClose={() => setDeleteConfirm(null)}
          confirmStyle="danger"
        />
      )}
    </div>
  );
};

export default CustomThemeManager;
