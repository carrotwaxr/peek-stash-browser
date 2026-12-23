export interface ServerBranding {
  displayName: string | null;
  logo: string | null;
}

export const BRANDING_NAME_MAX_LENGTH = 48;
export const BRANDING_LOGO_MAX_BYTES = 64 * 1024;
