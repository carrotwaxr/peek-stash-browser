import { type Page, expect, test } from "@playwright/test";
import { ListPage } from "./pages/ListPage";
import { completeSetup, createUser, deleteUser, signIn } from "./support/users";

/**
 * How a list opens: the cog's defaults (view, page size) and a default View,
 * the later choice winning. A throwaway user keeps the settings.
 */
test.describe("List defaults", () => {
  let userId: number | undefined;

  test.afterEach(async ({ page }) => {
    if (userId !== undefined) {
      await deleteUser(page.request, userId);
      userId = undefined;
    }
  });

  /** Chooses a default in the page's cog and waits for the save */
  const chooseDefault = async (page: Page, label: string, value: string) => {
    await page.getByRole("button", { name: "View settings" }).click();
    const saved = page.waitForResponse(
      (response) =>
        response.url().includes("/api/user/settings") &&
        response.request().method() === "PUT"
    );
    await page.getByLabel(label).selectOption(value);
    expect((await saved).ok()).toBe(true);
    await page.keyboard.press("Escape");
  };

  test("Tags opens in the view and page size chosen last, over a default View", async ({
    page,
    browser,
    baseURL,
  }) => {
    const user = await createUser(page.request, "list-defaults");
    userId = user.id;
    const context = await signIn(browser, baseURL, user);
    try {
      await completeSetup(context);
      const saved = await context.request.post("/api/user/filter-presets", {
        data: {
          artifactType: "tag",
          context: "tag",
          name: "Tree",
          filters: {},
          sort: "name",
          direction: "ASC",
          viewMode: "hierarchy",
          setAsDefault: true,
        },
      });
      expect(saved.ok()).toBe(true);

      const userPage = await context.newPage();
      const list = new ListPage(userPage);
      await list.goto("/tags");
      const cog = userPage.getByRole("button", { name: "View settings" });
      await cog.click();
      // The cog shows what the page opens in, so Grid is a change
      await expect(userPage.getByLabel("Default view mode")).toHaveValue(
        "hierarchy"
      );
      await userPage.keyboard.press("Escape");

      await chooseDefault(userPage, "Default view mode", "grid");
      await chooseDefault(userPage, "Default per page", "12");
      const sizes = userPage.getByLabel("Per Page:").first();
      await expect(sizes).toHaveValue("12");

      // Opened afresh, with nothing in the address
      const asked = userPage.waitForRequest(
        (request) =>
          request.url().endsWith("/api/library/tags") &&
          request.method() === "POST"
      );
      await userPage.goto("/tags");
      const body = (await asked).postDataJSON() as {
        filter: { per_page: number; sort: string };
      };
      expect(body.filter.per_page).toBe(12);
      expect(body.filter.sort).toBe("name");
      await expect(sizes).toHaveValue("12");
      expect(new URL(userPage.url()).search).toBe("");
      await expect(
        userPage.getByRole("button", { name: "View mode: Grid" })
      ).toBeVisible();
    } finally {
      await context.close();
    }
  });
});
