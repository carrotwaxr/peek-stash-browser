/**
 * DefaultThemeSection: an admin picks the theme of users who chose none. It
 * saves at once and the page follows, and another admin's custom theme shows
 * as the current value though it is not in this admin's list.
 */
import type { GetUserSettingsResponse } from "@peek/shared-types";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { SignedInWithQuery } from "@tests/helpers/SignedInWithQuery";
import { userSettingsResponse } from "@tests/helpers/userSettings";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type * as api from "@/api";
import DefaultThemeSection from "@/components/settings/DefaultThemeSection";
import { ThemeProvider } from "@/themes/ThemeProvider";
import { showError } from "@/utils/toast";

const { mockGet, mockPut } = vi.hoisted(() => ({
  mockGet: vi.fn(),
  mockPut: vi.fn(),
}));

vi.mock("@/api", async (importOriginal) => ({
  ...(await importOriginal<typeof api>()),
  apiGet: mockGet,
  apiPut: mockPut,
}));

vi.mock("@/utils/toast", () => ({ showError: vi.fn(), showSuccess: vi.fn() }));

const config = {
  mode: "dark" as const,
  fonts: { brand: "Inter", heading: "Inter", body: "Inter", mono: "monospace" },
  colors: {
    background: "#101010",
    backgroundSecondary: "#181818",
    backgroundCard: "#202020",
    text: "#f0f0f0",
    border: "#303030",
  },
  accents: { primary: "#3b82f6", secondary: "#8b5cf6" },
  status: {
    success: "#22c55e",
    error: "#ef4444",
    info: "#3b82f6",
    warning: "#f59e0b",
  },
};

let settings: GetUserSettingsResponse;

async function renderSection() {
  render(
    <SignedInWithQuery>
      <ThemeProvider>
        <DefaultThemeSection />
      </ThemeProvider>
    </SignedInWithQuery>
  );
  const select = screen.getByLabelText<HTMLSelectElement>("Theme");
  await waitFor(() => {
    expect(select).toBeEnabled();
  });
  return select;
}

describe("DefaultThemeSection", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    settings = userSettingsResponse();
    mockGet.mockImplementation((path: string) =>
      Promise.resolve(
        path === "/user/settings"
          ? settings
          : { themes: [{ id: 7, name: "Night Owl", config }] }
      )
    );
  });

  it("saves the picked theme and shows it to an admin who chose none", async () => {
    mockPut.mockResolvedValue({
      serverDefaultTheme: { key: "midnight", custom: null },
    });
    const select = await renderSection();
    expect(select.value).toBe("peek");
    expect(
      await screen.findByRole("option", { name: "Night Owl (custom)" })
    ).toBeInTheDocument();

    fireEvent.change(select, { target: { value: "midnight" } });

    await waitFor(() => {
      expect(select.value).toBe("midnight");
    });
    expect(mockPut.mock.calls).toEqual([
      ["/themes/default", { theme: "midnight" }],
    ]);
    expect(localStorage.getItem("app-theme")).toBe("midnight");
  });

  it("a refused save keeps the stored default and says so", async () => {
    mockPut.mockRejectedValue("refused");
    const select = await renderSection();
    fireEvent.change(select, { target: { value: "light" } });
    await waitFor(() => {
      expect(showError).toHaveBeenCalledWith(
        "Failed to update the default theme"
      );
    });
    expect(select.value).toBe("peek");
  });

  it("names another admin's custom theme", async () => {
    settings = userSettingsResponse({
      theme: "light",
      serverDefaultTheme: {
        key: "custom-9",
        custom: { name: "House", config },
      },
    });
    const select = await renderSection();
    expect(select.value).toBe("custom-9");
    expect(
      screen.getByRole("option", { name: "House (another admin's theme)" })
    ).toBeInTheDocument();
  });
});
