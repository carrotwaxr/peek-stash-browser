import { useLocation, useNavigate } from "react-router-dom";
import { useServerBranding } from "../../api/hooks/useServerBranding";
import { useUserSettings } from "../../api/hooks/useUserSettings";
import { getLandingPage } from "../../constants/navigation";
import { withBase } from "../../utils/basePath";

interface PeekLogoProps {
  size?: "small" | "default" | "large";
  variant?: "auto" | "active" | "inactive" | "text-only" | "icon-only";
}

export const PeekLogo = ({
  size = "default",
  variant = "auto",
}: PeekLogoProps) => {
  const navigate = useNavigate();
  const location = useLocation();
  const { data } = useUserSettings();
  const { data: branding } = useServerBranding();
  const logo = branding?.logo ?? withBase("/branding/logos/peek-logo.svg");
  const displayName = branding?.displayName ?? "peek";

  // Navigate to the user's landing page, from the settings query so a change
  // in Settings applies at once. Passes the current path so random mode
  // excludes the current page
  const handleClick = (e: React.MouseEvent) => {
    e.preventDefault();
    const destination = getLandingPage(
      data?.settings.landingPagePreference,
      location.pathname
    );
    void navigate(destination);
  };

  // Size configurations
  const sizeConfig = {
    small: {
      container: "gap-2",
      logoHeight: "h-6", // 24px
      logoWidth: "w-auto",
    },
    default: {
      container: "gap-2",
      logoHeight: "h-8", // 32px
      logoWidth: "w-auto",
    },
    large: {
      container: "gap-3",
      logoHeight: "h-12", // 48px
      logoWidth: "w-auto",
    },
  };

  const config = sizeConfig[size];

  return (
    <a
      href={withBase("/")}
      onClick={handleClick}
      aria-label={displayName}
      className={`flex min-w-0 items-center ${config.container} hover:opacity-80 transition-opacity duration-200 cursor-pointer`}
    >
      {variant !== "text-only" && (
        <img
          src={logo}
          alt={branding?.displayName ?? "Peek"}
          className={`${config.logoHeight} ${config.logoWidth} max-w-16 shrink-0 object-contain`}
        />
      )}
      {variant !== "icon-only" && (
        <span
          className={
            branding?.displayName
              ? "truncate text-lg font-bold"
              : "truncate text-3xl font-brand"
          }
          style={{
            color: "var(--accent-primary)",
            fontFamily: branding?.displayName ? undefined : "var(--font-brand)",
          }}
        >
          {displayName}
        </span>
      )}
    </a>
  );
};
