/**
 * The server default theme: what it reads as when unset, built-in, an
 * admin's custom theme, or a key naming nothing that still counts.
 */
import type { CustomTheme, ServerSettings } from "@prisma/client";
import { beforeEach, describe, expect, it, vi } from "vitest";
import prisma from "../../prisma/singleton.js";
import { getServerDefaultTheme } from "../../services/ThemeService.js";
import { partialRow } from "../helpers/prismaMock.js";

vi.mock(
  "../../prisma/singleton.js",
  () => import("../helpers/prismaSingletonMock.js")
);

const mockPrisma = vi.mocked(prisma, true);
const PEEK = { key: "peek", custom: null };

const storeDefault = (defaultTheme: string | null) =>
  mockPrisma.serverSettings.findUnique.mockResolvedValue(
    partialRow<ServerSettings>({ defaultTheme })
  );

describe("getServerDefaultTheme", () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  it("is peek while no admin has saved a server setting", async () => {
    mockPrisma.serverSettings.findUnique.mockResolvedValue(null);
    expect(await getServerDefaultTheme()).toEqual(PEEK);
  });

  it.each([null, "dark", "custom-x"])(
    "is peek when the stored key is %j",
    async (stored) => {
      storeDefault(stored);
      expect(await getServerDefaultTheme()).toEqual(PEEK);
      expect(mockPrisma.customTheme.findFirst).not.toHaveBeenCalled();
    }
  );

  it("answers a built-in key", async () => {
    storeDefault("midnight");
    expect(await getServerDefaultTheme()).toEqual({
      key: "midnight",
      custom: null,
    });
  });

  it("answers an admin's custom theme with its name and config", async () => {
    storeDefault("custom-4");
    const config = { mode: "dark" };
    mockPrisma.customTheme.findFirst.mockResolvedValue(
      partialRow<CustomTheme>({ name: "House", config })
    );
    expect(await getServerDefaultTheme()).toEqual({
      key: "custom-4",
      custom: { name: "House", config },
    });
  });

  it("is peek once the theme is gone or its owner is no longer an admin", async () => {
    storeDefault("custom-4");
    mockPrisma.customTheme.findFirst.mockResolvedValue(null);
    expect(await getServerDefaultTheme()).toEqual(PEEK);
    expect(mockPrisma.customTheme.findFirst).toHaveBeenCalledWith({
      where: { id: 4, user: { role: "ADMIN" } },
      select: { name: true, config: true },
    });
  });
});
