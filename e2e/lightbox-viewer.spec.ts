import { type Page, expect, test } from "@playwright/test";
import { ListPage } from "./pages/ListPage";
import { requireData } from "./support/data";
import { completeSetup, createUser, deleteUser, signIn } from "./support/users";

/**
 * What the image viewer shows while it opens, reopens and turns pages: the
 * image, never an endless spinner, and never a blank frame between two
 * images. A throwaway user opens the images (each open can record a view)
 * and is deleted afterwards. Two images a page, so the replay's few images
 * give several pages.
 */

const PER_PAGE = 2;

/** The id of the image the viewer shows (loaded and opaque), or null for none */
const shownImage = (page: Page) =>
  page.evaluate(() => {
    const dialog = document.querySelector('[aria-label="Image viewer"]');
    const shown = [...(dialog?.querySelectorAll("img") ?? [])].find(
      (img) =>
        img.complete &&
        img.naturalWidth > 0 &&
        img.checkVisibility({ opacityProperty: true, visibilityProperty: true })
    );
    if (!shown) return null;
    const path = new URL(shown.src).searchParams.get("path") ?? shown.src;
    return /\/image\/([^/?]+)\//.exec(path)?.[1] ?? null;
  });

test.describe("Image viewer display", () => {
  let userId: number | undefined;

  test.afterEach(async ({ page }) => {
    if (userId !== undefined) {
      await deleteUser(page.request, userId);
      userId = undefined;
    }
  });

  test("closing the viewer and opening the same image again shows it", async ({
    page,
    browser,
    baseURL,
  }) => {
    const user = await createUser(page.request, "viewer-reopen");
    userId = user.id;
    const context = await signIn(browser, baseURL, user);
    try {
      await completeSetup(context);
      const userPage = await context.newPage();
      const list = new ListPage(userPage);
      await list.goto("/images?view=wall");
      const tile = userPage.locator(".wall-item").first();
      await expect(tile).toBeVisible({ timeout: 15_000 });
      const viewer = userPage.getByRole("dialog", { name: "Image viewer" });

      // The second and later opens find the image in the browser's cache,
      // where its load event comes at once
      for (let open = 1; open <= 6; open++) {
        await tile.click();
        await expect(viewer).toBeVisible();
        await expect
          .poll(() => shownImage(userPage), { message: `open ${open}` })
          .not.toBeNull();
        await expect(viewer.locator(".animate-spin")).toHaveCount(0);
        await userPage.keyboard.press("Escape");
        await expect(viewer).toBeHidden();
      }
    } finally {
      await context.close();
    }
  });

  test("turning images and pages goes from one image to the next with no blank frame", async ({
    page,
    browser,
    baseURL,
  }) => {
    const user = await createUser(page.request, "viewer-turn");
    userId = user.id;
    const context = await signIn(browser, baseURL, user);
    try {
      await completeSetup(context);
      const userPage = await context.newPage();
      const list = new ListPage(userPage);
      await list.goto(`/images?view=wall&per_page=${PER_PAGE}`);
      const tiles = userPage.locator(".wall-item");
      await expect(tiles.first()).toBeVisible({ timeout: 15_000 });
      requireData((await tiles.count()) === PER_PAGE, "a full page of images");
      await tiles.first().click();
      await expect.poll(() => shownImage(userPage)).not.toBeNull();

      // A slow list and slow images: a wait the viewer must cover
      await userPage.route("**/api/library/images", async (route) => {
        await new Promise((resolve) => setTimeout(resolve, 150));
        await route.continue();
      });
      await userPage.route("**/api/proxy/**", async (route) => {
        await new Promise((resolve) => setTimeout(resolve, 150));
        await route.continue();
      });

      // Every frame from here on: is an image on screen?
      await userPage.evaluate(() => {
        const probe = window as unknown as { blank: number; frames: number };
        probe.blank = 0;
        probe.frames = 0;
        const look = () => {
          const dialog = document.querySelector('[aria-label="Image viewer"]');
          const shown = [...(dialog?.querySelectorAll("img") ?? [])].some(
            (img) =>
              img.complete &&
              img.naturalWidth > 0 &&
              img.checkVisibility({
                opacityProperty: true,
                visibilityProperty: true,
              })
          );
          probe.frames++;
          if (!shown) probe.blank++;
          requestAnimationFrame(look);
        };
        requestAnimationFrame(look);
      });

      // Two images on, so one of the turns crosses to the next page, and back
      const seen = [await shownImage(userPage)];
      for (const key of ["ArrowRight", "ArrowRight", "ArrowLeft"]) {
        const before = await shownImage(userPage);
        await userPage.keyboard.press(key);
        await expect.poll(() => shownImage(userPage)).not.toBe(before);
        await expect.poll(() => shownImage(userPage)).not.toBeNull();
        seen.push(await shownImage(userPage));
      }
      expect(seen[3], "back across the page").toBe(seen[1]);
      expect(new Set(seen).size).toBe(3);

      // Settled on an image the browser has cached: no spinner left behind
      await userPage.waitForTimeout(500);
      await expect(
        userPage
          .getByRole("dialog", { name: "Image viewer" })
          .locator(".animate-spin")
      ).toHaveCount(0);

      const counts = await userPage.evaluate(() => {
        const { blank, frames } = window as unknown as {
          blank: number;
          frames: number;
        };
        return { blank, frames };
      });
      expect(counts.frames).toBeGreaterThan(10);
      expect(counts.blank, `of ${counts.frames} frames`).toBe(0);
    } finally {
      await context.close();
    }
  });
});
