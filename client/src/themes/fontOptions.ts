interface FontOption {
  value: string;
  label: string;
}

/** Never empty: the first entry is a new custom theme's default */
type FontOptionList = [FontOption, ...FontOption[]];

/**
 * The fonts the custom theme editor offers. Apart from themes.ts, which every
 * page loads: only the editor needs them.
 */
export const fontOptions: Record<
  "brand" | "heading" | "body" | "mono",
  FontOptionList
> = {
  brand: [{ value: "'Lilita One', cursive", label: "Lilita One" }],
  heading: [
    {
      value: "'Poppins', -apple-system, BlinkMacSystemFont, sans-serif",
      label: "Poppins",
    },
    {
      value: "'Outfit', -apple-system, BlinkMacSystemFont, sans-serif",
      label: "Outfit",
    },
    {
      value: "'Space Grotesk', -apple-system, BlinkMacSystemFont, sans-serif",
      label: "Space Grotesk",
    },
    {
      value: "'Manrope', -apple-system, BlinkMacSystemFont, sans-serif",
      label: "Manrope",
    },
  ],
  body: [
    {
      value:
        "'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
      label: "Inter",
    },
    {
      value:
        "'Rubik', -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
      label: "Rubik",
    },
    {
      value:
        "'Work Sans', -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
      label: "Work Sans",
    },
    {
      value:
        "'DM Sans', -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
      label: "DM Sans",
    },
  ],
  mono: [
    {
      value: "'JetBrains Mono', 'Courier New', monospace",
      label: "JetBrains Mono",
    },
    { value: "'Fira Code', 'Courier New', monospace", label: "Fira Code" },
    { value: "'Space Mono', 'Courier New', monospace", label: "Space Mono" },
  ],
};
