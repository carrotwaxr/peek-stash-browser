import type { ServerBranding } from "@peek/shared-types/branding.js";
import { useQuery } from "@tanstack/react-query";
import { apiGet } from "../index";

export const serverBrandingKey = ["serverBranding"] as const;

export const useServerBranding = () =>
  useQuery({
    queryKey: serverBrandingKey,
    queryFn: () => apiGet<ServerBranding>("/branding"),
    staleTime: 60_000,
  });
