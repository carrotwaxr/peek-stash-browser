import { useRef, useState } from "react";
import {
  BRANDING_LOGO_MAX_BYTES,
  BRANDING_NAME_MAX_LENGTH,
  type ServerBranding,
} from "@peek/shared-types/branding.js";
import { useQueryClient } from "@tanstack/react-query";
import { apiPut, getErrorMessage } from "../../api";
import {
  serverBrandingKey,
  useServerBranding,
} from "../../api/hooks/useServerBranding";
import { withBase } from "../../utils/basePath";
import { showError, showSuccess } from "../../utils/toast";
import { Button, Paper } from "../ui/index";

const logoTypes = ["image/png", "image/jpeg", "image/webp"];

const BrandingForm = ({ branding }: { branding: ServerBranding }) => {
  const queryClient = useQueryClient();
  const [name, setName] = useState(branding.displayName ?? "");
  const [logo, setLogo] = useState(branding.logo);
  const [saving, setSaving] = useState(false);
  const [reading, setReading] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);

  const readLogo = (file: File) => {
    if (!logoTypes.includes(file.type) || file.size > BRANDING_LOGO_MAX_BYTES) {
      showError("Use a PNG, JPEG or WebP logo up to 64 KiB");
      return;
    }
    const reader = new FileReader();
    setReading(true);
    reader.onload = () => {
      if (typeof reader.result === "string") setLogo(reader.result);
    };
    reader.onerror = () => showError("Could not read the logo");
    reader.onloadend = () => setReading(false);
    reader.readAsDataURL(file);
  };

  const save = async (e: React.SubmitEvent<HTMLFormElement>) => {
    e.preventDefault();
    setSaving(true);
    try {
      const updated = await apiPut<ServerBranding>("/branding", {
        displayName: name.trim() || null,
        logo,
      });
      setName(updated.displayName ?? "");
      setLogo(updated.logo);
      queryClient.setQueryData(serverBrandingKey, updated);
      if (fileInput.current) fileInput.current.value = "";
      showSuccess("Branding updated");
    } catch (error) {
      showError(getErrorMessage(error, "Failed to update branding"));
    } finally {
      setSaving(false);
    }
  };

  return (
    <form className="space-y-4" onSubmit={(e) => void save(e)}>
      <fieldset disabled={saving || reading} className="space-y-4">
        <label className="block">
          <span className="block mb-1">Display name</span>
          <input
            className="w-full rounded-lg border px-4 py-2"
            style={{
              backgroundColor: "var(--bg-secondary)",
              borderColor: "var(--border-color)",
            }}
            value={name}
            maxLength={BRANDING_NAME_MAX_LENGTH}
            placeholder="Peek Stash Browser"
            onChange={(e) => setName(e.target.value)}
          />
        </label>
        <div className="flex items-center gap-4">
          <img
            src={logo ?? withBase("/branding/logos/peek-logo.svg")}
            alt="Logo preview"
            className="h-12 w-16 object-contain"
          />
          <label className="min-w-0">
            <span className="block mb-1">
              Logo (PNG, JPEG or WebP, up to 64 KiB)
            </span>
            <input
              ref={fileInput}
              className="w-full"
              type="file"
              accept={logoTypes.join(",")}
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) readLogo(file);
              }}
            />
          </label>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button type="submit">Save Branding</Button>
          <Button
            type="button"
            variant="secondary"
            disabled={logo === null}
            onClick={() => {
              setLogo(null);
              if (fileInput.current) fileInput.current.value = "";
            }}
          >
            Use Peek Logo
          </Button>
        </div>
      </fieldset>
    </form>
  );
};

const BrandingSection = () => {
  const { data, isError, refetch } = useServerBranding();
  return (
    <Paper>
      <Paper.Header
        title="Instance Branding"
        subtitle="Customize the login and navigation. Leave the name blank to use Peek."
      />
      <Paper.Body>
        {data ? (
          <BrandingForm branding={data} />
        ) : isError ? (
          <Button type="button" onClick={() => void refetch()}>
            Retry Loading Branding
          </Button>
        ) : (
          <p>Loading branding…</p>
        )}
      </Paper.Body>
    </Paper>
  );
};

export default BrandingSection;
