/**
 * The server default theme (#574): an admin sets it, every user reads it
 * beside their own choice, and it falls back to peek when its theme or its
 * owner's admin role goes.
 */
import type { ServerDefaultTheme } from "@peek/shared-types/themes.js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { TEST_ADMIN } from "../fixtures/testEntities.js";
import { createApiUser } from "../helpers/accessFixture.js";
import { type TestClient, adminClient } from "../helpers/testClient.js";

interface Settings {
  settings: { theme: string | null; serverDefaultTheme: ServerDefaultTheme };
}

const PEEK = { key: "peek", custom: null };

const config = {
  mode: "dark",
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

describe("server default theme (integration)", () => {
  let viewer: { id: number; client: TestClient };
  let secondAdmin: { id: number; client: TestClient };

  const read = async (client: TestClient) => {
    const res = await client.get<Settings>("/api/user/settings");
    expect(res.status).toBe(200);
    const { theme, serverDefaultTheme } = res.data.settings;
    return { theme, serverDefaultTheme };
  };
  const createTheme = async (client: TestClient, name: string) => {
    const res = await client.post<{ theme: { id: number } }>(
      "/api/themes/custom",
      { name, config }
    );
    expect(res.status).toBe(201);
    return res.data.theme.id;
  };

  beforeAll(async () => {
    await adminClient.login(TEST_ADMIN.username, TEST_ADMIN.password);
    viewer = await createApiUser("default_theme_viewer", "default_theme_pw_1");
    secondAdmin = await createApiUser(
      "default_theme_admin",
      "default_theme_pw_1",
      "ADMIN"
    );
  }, 60000);

  afterAll(async () => {
    await adminClient.put("/api/themes/default", { theme: null });
    await adminClient.delete(`/api/user/${viewer.id}`);
    await adminClient.delete(`/api/user/${secondAdmin.id}`);
  }, 60000);

  it("a new user has no theme of their own and reads peek as the default", async () => {
    expect(await read(viewer.client)).toEqual({
      theme: null,
      serverDefaultTheme: PEEK,
    });
  });

  it("a built-in default reaches a user who chose none, and leaves a choice alone", async () => {
    const set = await adminClient.put("/api/themes/default", {
      theme: "midnight",
    });
    expect(set.status).toBe(200);
    const midnight = { key: "midnight", custom: null };
    expect(await read(viewer.client)).toEqual({
      theme: null,
      serverDefaultTheme: midnight,
    });

    await viewer.client.put("/api/user/settings", { theme: "peek" });
    expect(await read(viewer.client)).toEqual({
      theme: "peek",
      serverDefaultTheme: midnight,
    });
    await viewer.client.put("/api/user/settings", { theme: null });
    expect((await read(viewer.client)).theme).toBeNull();
  });

  it("another user's custom theme is refused", async () => {
    const id = await createTheme(viewer.client, "Mine");
    const res = await adminClient.put("/api/themes/default", {
      theme: `custom-${id}`,
    });
    expect(res.status).toBe(400);
  });

  it("an admin's custom theme reaches users with later edits, until its owner is demoted or deletes it", async () => {
    const admin = secondAdmin.client;
    const id = await createTheme(admin, "House");
    const key = `custom-${id}`;
    expect(
      (await admin.put("/api/themes/default", { theme: key })).status
    ).toBe(200);
    await admin.put(`/api/themes/custom/${id}`, { name: "House 2" });
    const house = { key, custom: { name: "House 2", config } };
    expect((await read(viewer.client)).serverDefaultTheme).toEqual(house);
    // Naming it as their own choice stays refused: it is not their theme
    const chosen = await viewer.client.put("/api/user/settings", {
      theme: key,
    });
    expect(chosen.status).toBe(400);

    const role = (to: string) =>
      adminClient.put(`/api/user/${secondAdmin.id}/role`, { role: to });
    expect((await role("USER")).ok).toBe(true);
    expect((await read(viewer.client)).serverDefaultTheme).toEqual(PEEK);
    expect((await role("ADMIN")).ok).toBe(true);
    expect((await read(viewer.client)).serverDefaultTheme).toEqual(house);

    await admin.login("default_theme_admin", "default_theme_pw_1");
    expect((await admin.delete(`/api/themes/custom/${id}`)).ok).toBe(true);
    expect((await read(viewer.client)).serverDefaultTheme).toEqual(PEEK);
  });
});
