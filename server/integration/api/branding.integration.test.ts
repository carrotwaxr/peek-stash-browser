import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { TEST_ADMIN } from "../fixtures/testEntities.js";
import { createApiUser } from "../helpers/accessFixture.js";
import { TestClient, adminClient } from "../helpers/testClient.js";

const endpoint = "/api/branding";
const defaults = { displayName: null, logo: null };
const branding = {
  displayName: "Studio Nord",
  logo: "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jPfkAAAAASUVORK5CYII=",
};

describe("server branding", () => {
  const anonymous = new TestClient();
  let viewer: { id: number; client: TestClient };

  beforeAll(async () => {
    await adminClient.login(TEST_ADMIN.username, TEST_ADMIN.password);
    viewer = await createApiUser("branding_viewer", "branding_viewer_pw_1");
  });

  afterAll(async () => {
    await adminClient.put(endpoint, defaults);
    await adminClient.delete(`/api/user/${viewer.id}`);
  });

  it("allows anonymous reads and only allows admins to change branding", async () => {
    expect((await anonymous.get(endpoint)).data).toEqual(defaults);
    expect((await anonymous.put(endpoint, branding)).status).toBe(401);
    expect((await viewer.client.put(endpoint, branding)).status).toBe(403);
    expect((await adminClient.put(endpoint, branding)).status).toBe(200);
    expect((await anonymous.get(endpoint)).data).toEqual(branding);

    expect(
      (
        await adminClient.put(endpoint, {
          ...branding,
          logo: "data:image/png;base64,AAAA",
        })
      ).status
    ).toBe(400);
    expect((await anonymous.get(endpoint)).data).toEqual(branding);

    expect((await adminClient.put(endpoint, defaults)).status).toBe(200);
    expect((await anonymous.get(endpoint)).data).toEqual(defaults);
  });
});
