// client/src/components/ui/__tests__/Lightbox.test.jsx
import {
  type ComponentProps,
  type ReactElement,
  type ReactNode,
  useLayoutEffect,
} from "react";
import type { ImageListItem } from "@peek/shared-types";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  act,
  fireEvent,
  render as renderPlain,
  screen,
  waitFor,
} from "@testing-library/react";
import { permissions } from "@tests/helpers/permissions";
import { createAuthValue, must } from "@tests/testUtils";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  apiPost,
  getMyPermissions,
  imageViewHistoryApi,
  libraryApi,
} from "@/api";
import { queryKeys } from "@/api/queryKeys";
import Lightbox from "../../../src/components/ui/Lightbox";
import { AuthContext } from "../../../src/contexts/AuthContextProvider";
import { useRatingHotkeys } from "../../../src/hooks/useRatingHotkeys";
import { controlMatchMedia } from "../../helpers/matchMedia";

// Mock the API (the rating hooks reach `libraryApi` through its own module)
const { mockLibraryApi } = vi.hoisted(() => ({
  mockLibraryApi: {
    updateRating: vi.fn(),
    updateFavorite: vi.fn(),
  },
}));
vi.mock("@/api/library", () => ({ libraryApi: mockLibraryApi }));
vi.mock("@/api", () => ({
  apiGet: vi.fn().mockResolvedValue({ settings: {} }),
  apiPost: vi.fn().mockResolvedValue({}),
  getMyPermissions: vi.fn().mockResolvedValue({ permissions: {} }),
  libraryApi: mockLibraryApi,
  imageViewHistoryApi: {
    recordView: vi.fn().mockResolvedValue({}),
    incrementO: vi.fn().mockResolvedValue({}),
  },
}));

/** The cache the lightbox's rating and favorite saves write into */
let queryClient: QueryClient;
const withClient = (ui: ReactElement) => (
  <QueryClientProvider client={queryClient}>
    <AuthContext.Provider
      value={createAuthValue({
        isAuthenticated: true,
        user: { id: 1, username: "viewer", role: "USER", setupCompleted: true },
      })}
    >
      {ui}
    </AuthContext.Provider>
  </QueryClientProvider>
);
/** Renders inside the test's QueryClientProvider; rerender keeps it */
function render(ui: ReactElement) {
  const result = renderPlain(withClient(ui));
  return {
    ...result,
    rerender: (next: ReactElement) => result.rerender(withClient(next)),
  };
}

// Mock useFullscreen hook
vi.mock("../../../hooks/useFullscreen", () => ({
  useFullscreen: () => ({
    isFullscreen: false,
    toggleFullscreen: vi.fn(),
    supportsFullscreen: true,
  }),
}));

// Mock react-swipeable
vi.mock("react-swipeable", () => ({
  useSwipeable: () => ({}),
}));

// Helper to create mock images
const createMockImages = (page: number, perPage = 10): ImageListItem[] =>
  Array.from(
    { length: perPage },
    (_, i) =>
      ({
        id: `page${page}-image${i}`,
        paths: {
          image: `http://example.com/page${page}/image${i}.jpg`,
          thumbnail: `http://example.com/page${page}/thumb${i}.jpg`,
        },
        title: `Page ${page} Image ${i}`,
      }) as ImageListItem
  );

/** The file of the image at an index */
const urlOf = (images: ImageListItem[], index: number) =>
  must(images[index], `image ${index}`).paths.image;

describe("Lightbox", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    queryClient = new QueryClient({
      defaultOptions: {
        queries: { retry: false },
        mutations: { retry: false },
      },
    });
    mockLibraryApi.updateRating.mockResolvedValue({
      success: true,
      rating: { id: 1, instanceId: "inst-1", rating: 80, favorite: false },
    });
    mockLibraryApi.updateFavorite.mockResolvedValue({
      success: true,
      rating: { id: 1, instanceId: "inst-1", rating: null, favorite: true },
    });
  });

  describe("basic rendering", () => {
    it("renders image when open", () => {
      const images = createMockImages(1, 5);
      render(
        <Lightbox
          images={images}
          initialIndex={0}
          isOpen={true}
          onClose={vi.fn()}
        />
      );

      const img = screen.getByRole("img");
      expect(img.getAttribute("src")).toBe(urlOf(images, 0));
    });

    it("does not render when closed", () => {
      const images = createMockImages(1, 5);
      const { container } = render(
        <Lightbox
          images={images}
          initialIndex={0}
          isOpen={false}
          onClose={vi.fn()}
        />
      );

      expect(container.firstChild).toBeNull();
    });
  });

  /** The viewer with the props a list page gives it */
  const viewer = (props: Partial<ComponentProps<typeof Lightbox>>) => (
    <Lightbox
      images={createMockImages(1, 3)}
      isOpen={true}
      onClose={vi.fn()}
      {...props}
    />
  );
  const media = (container: HTMLElement) => [
    ...container.querySelectorAll<HTMLElement>("img, video"),
  ];
  const srcOf = (el: HTMLElement | undefined) => el?.getAttribute("src");
  /** The one picture on screen; undefined while none has loaded */
  const onScreen = (container: HTMLElement) =>
    srcOf(media(container).find((el) => el.style.opacity === "1"));
  /** The picture's load event */
  const load = (container: HTMLElement, src: string | null | undefined) =>
    fireEvent.load(
      must(
        media(container).find((el) => srcOf(el) === src),
        `the picture ${src}`
      )
    );
  const press = (key: string) => {
    fireEvent.keyDown(document.activeElement ?? document.body, { key });
  };

  describe("the picture on screen", () => {
    const page1 = createMockImages(1, 3);
    const page2 = createMockImages(2, 3);

    it("stays until the next image has loaded, then the two swap", () => {
      const { container } = render(viewer({ images: page1 }));
      expect(onScreen(container)).toBeUndefined();
      load(container, urlOf(page1, 0));
      expect(onScreen(container)).toBe(urlOf(page1, 0));

      press("ArrowRight");
      expect(onScreen(container)).toBe(urlOf(page1, 0));
      load(container, urlOf(page1, 1));
      expect(onScreen(container)).toBe(urlOf(page1, 1));
      expect(media(container)).toHaveLength(1);
    });

    it("moves on past an image that fails to load", () => {
      const { container } = render(viewer({ images: page1 }));
      load(container, urlOf(page1, 0));
      press("ArrowRight");
      fireEvent.error(
        must(
          media(container).find((el) => srcOf(el) === urlOf(page1, 1)),
          "the next picture"
        )
      );
      expect(onScreen(container)).toBe(urlOf(page1, 1));
    });

    it("stays through a page turn, and the old page's image at the new index never loads", () => {
      const { container, rerender } = render(
        viewer({ images: page1, initialIndex: 2, totalCount: 6 })
      );
      load(container, urlOf(page1, 2));

      // The host turned the page: the new index, still the old images
      const turning = { initialIndex: 0, totalCount: 6, transitionKey: 1 };
      rerender(
        viewer({ ...turning, images: page1, isPageTransitioning: true })
      );
      expect(media(container).map(srcOf)).toEqual([urlOf(page1, 2)]);
      expect(screen.getByText("3 / 6")).toBeTruthy();
      expect(screen.getByText("Page 1 Image 2")).toBeTruthy();

      // The new images, before and after the host says the turn is over
      rerender(
        viewer({ ...turning, images: page2, isPageTransitioning: true })
      );
      expect(onScreen(container)).toBe(urlOf(page1, 2));
      rerender(
        viewer({ ...turning, images: page2, pageOffset: 3, transitionKey: 2 })
      );
      expect(onScreen(container)).toBe(urlOf(page1, 2));
      expect(screen.getByText("4 / 6")).toBeTruthy();

      load(container, urlOf(page2, 0));
      expect(onScreen(container)).toBe(urlOf(page2, 0));
      expect(media(container)).toHaveLength(1);
    });

    it("shows when its load event comes before the opening's effects ran", () => {
      // A cached image loads at once: a layout effect is as early as it gets
      const LoadsAtOnce = ({ isOpen }: { isOpen: boolean }) => {
        useLayoutEffect(() => {
          const img = document.querySelector('[role="dialog"] img');
          if (isOpen && img) img.dispatchEvent(new Event("load"));
        }, [isOpen]);
        return null;
      };
      const ui = (isOpen: boolean) => (
        <>
          {viewer({ images: page1, isOpen })}
          <LoadsAtOnce isOpen={isOpen} />
        </>
      );
      const { container, rerender } = render(ui(true));
      expect(onScreen(container)).toBe(urlOf(page1, 0));
      rerender(ui(false));
      expect(media(container)).toHaveLength(0);
      rerender(ui(true));
      expect(onScreen(container)).toBe(urlOf(page1, 0));
    });

    it("shows a spinner only for a wait worth one", () => {
      vi.useFakeTimers();
      try {
        const { container } = render(viewer({ images: page1 }));
        const spinner = () => container.querySelector(".animate-spin");
        expect(spinner()).toBeNull();
        act(() => void vi.advanceTimersByTime(400));
        expect(spinner()).not.toBeNull();
        load(container, urlOf(page1, 0));
        expect(spinner()).toBeNull();
      } finally {
        vi.useRealTimers();
      }
    });

    it("moves to the last image when the page comes back shorter", () => {
      const { container, rerender } = render(
        viewer({ images: page1, initialIndex: 2 })
      );
      load(container, urlOf(page1, 2));
      rerender(viewer({ images: page1.slice(0, 2), initialIndex: 2 }));
      load(container, urlOf(page1, 1));
      expect(onScreen(container)).toBe(urlOf(page1, 1));
      expect(screen.getByText("2 / 2")).toBeTruthy();
    });
  });

  describe("while a page loads", () => {
    const images = createMockImages(1, 3).map((image) => ({
      ...image,
      instanceId: "inst-1",
    }));

    it("a rating, a favorite and the arrows do nothing: the index is the next page's", async () => {
      const onPageBoundary = vi.fn(() => true);
      const { container } = render(
        viewer({
          images,
          initialIndex: 0,
          isPageTransitioning: true,
          onPageBoundary,
        })
      );
      expect(media(container)).toHaveLength(0);
      press("r");
      press("4");
      press("r");
      press("f");
      press("ArrowLeft");
      press("ArrowRight");
      await act(async () => {
        await Promise.resolve();
      });
      expect(libraryApi.updateRating).not.toHaveBeenCalled();
      expect(libraryApi.updateFavorite).not.toHaveBeenCalled();
      expect(onPageBoundary).not.toHaveBeenCalled();
    });
  });

  describe("timers", () => {
    const images = createMockImages(1, 3).map((image) => ({
      ...image,
      instanceId: "inst-1",
    }));
    beforeEach(() => void vi.useFakeTimers());
    afterEach(() => void vi.useRealTimers());
    const wait = (ms: number) => act(() => void vi.advanceTimersByTime(ms));

    it("records one view after 3 seconds on screen, and none more when its row changes", () => {
      const { container, rerender } = render(viewer({ images }));
      wait(4000);
      expect(imageViewHistoryApi.recordView).not.toHaveBeenCalled();
      load(container, urlOf(images, 0));
      wait(3000);
      expect(imageViewHistoryApi.recordView).toHaveBeenCalledTimes(1);
      expect(imageViewHistoryApi.recordView).toHaveBeenCalledWith(
        images[0]?.id,
        "inst-1"
      );
      rerender(
        viewer({
          images: images.map((image) => ({ ...image, favorite: true })),
        })
      );
      wait(4000);
      expect(imageViewHistoryApi.recordView).toHaveBeenCalledTimes(1);
    });

    it("the slideshow gives each image its full time from when it shows", () => {
      const { container } = render(viewer({ images, autoPlay: true }));
      wait(9000);
      expect(screen.getByText("1 / 3")).toBeTruthy();
      load(container, urlOf(images, 0));
      wait(4900);
      expect(screen.getByText("1 / 3")).toBeTruthy();
      wait(200);
      expect(screen.getByText("2 / 3")).toBeTruthy();
    });
  });

  describe("fullscreen exit behavior", () => {
    it("exits fullscreen when close button is clicked", () => {
      const exitFullscreen = vi.fn().mockResolvedValue(undefined);
      Object.defineProperty(document, "fullscreenElement", {
        value: document.body,
        writable: true,
        configurable: true,
      });
      document.exitFullscreen = exitFullscreen;

      const onClose = vi.fn();
      render(
        <Lightbox
          images={[{ id: "1", paths: { image: "/test.jpg" } }] as any}
          isOpen={true}
          onClose={onClose}
          {...({ supportsFullscreen: true } as any)}
        />
      );

      const closeButton = screen.getByLabelText("Close lightbox");
      fireEvent.click(closeButton);

      expect(exitFullscreen).toHaveBeenCalled();
      expect(onClose).toHaveBeenCalled();
    });
  });

  describe("keyboard", () => {
    const image: ImageListItem = {
      id: "img-1",
      instanceId: "inst-1",
      title: "Image one",
      code: null,
      details: null,
      photographer: null,
      urls: [],
      date: null,
      studio: null,
      studioId: null,
      rating100: null,
      favorite: false,
      oCounter: 0,
      viewCount: 0,
      lastViewedAt: null,
      organized: false,
      filePath: null,
      width: null,
      height: null,
      fileSize: null,
      paths: { thumbnail: "/t.jpg", preview: "/p.jpg", image: "/i.jpg" },
      performers: [],
      tags: [],
      galleries: [],
      stashCreatedAt: null,
      stashUpdatedAt: null,
    };

    /** A performer page: its own r-then-number rating hotkeys. */
    const PerformerPage = ({ children }: { children: ReactNode }) => {
      useRatingHotkeys({
        setRating: (rating) =>
          void libraryApi.updateRating("performer", "p-1", rating, "inst-1"),
      });
      return <>{children}</>;
    };

    it("r then 4 with the lightbox open over a performer page rates the image once and the performer never", async () => {
      render(
        <PerformerPage>
          <Lightbox images={[image]} isOpen={true} onClose={vi.fn()} />
        </PerformerPage>
      );

      press("r");
      press("4");
      await act(async () => {
        await Promise.resolve();
      });

      expect(libraryApi.updateRating).toHaveBeenCalledTimes(1);
      expect(libraryApi.updateRating).toHaveBeenCalledWith(
        "image",
        "img-1",
        80,
        "inst-1"
      );
    });

    it("a favorite set in the lightbox is in the cached Images page after it closes", async () => {
      const listKey = queryKeys.images.list(undefined, { page: 1 });
      const row = (instanceId: string, favorite: boolean) => ({
        id: "img-1",
        instanceId,
        title: "Image one",
        rating100: null,
        favorite,
      });
      queryClient.setQueryData(listKey, {
        findImages: {
          count: 2,
          images: [row("inst-1", false), row("inst-2", false)],
        },
      });
      const lightbox = (isOpen: boolean) => (
        <Lightbox images={[image]} isOpen={isOpen} onClose={vi.fn()} />
      );
      const { rerender } = render(lightbox(true));

      fireEvent.keyDown(document.activeElement ?? document.body, { key: "r" });
      fireEvent.keyDown(document.activeElement ?? document.body, { key: "f" });
      await waitFor(() =>
        expect(libraryApi.updateFavorite).toHaveBeenCalledWith(
          "image",
          "img-1",
          true,
          "inst-1"
        )
      );
      rerender(lightbox(false));

      await waitFor(() =>
        expect(queryClient.getQueryData(listKey)).toEqual({
          findImages: {
            count: 2,
            images: [row("inst-1", true), row("inst-2", false)],
          },
        })
      );
    });

    it("is a modal dialog that holds focus while open", () => {
      render(<Lightbox images={[image]} isOpen={true} onClose={vi.fn()} />);

      const dialog = screen.getByRole("dialog", { name: "Image viewer" });
      expect(dialog.getAttribute("aria-modal")).toBe("true");
      expect(dialog.contains(document.activeElement)).toBe(true);
    });

    it("Escape closes it and the arrows page through its images", () => {
      const onClose = vi.fn();
      const second: ImageListItem = {
        ...image,
        id: "img-2",
        paths: { thumbnail: "/t2.jpg", preview: "/p2.jpg", image: "/i2.jpg" },
      };
      const { container } = render(
        <Lightbox images={[image, second]} isOpen={true} onClose={onClose} />
      );
      const src = () =>
        screen.getByRole("img", { name: "Image one" }).getAttribute("src");
      load(container, "/i.jpg");

      press("ArrowRight");
      load(container, "/i2.jpg");
      expect(src()).toBe("/i2.jpg");
      press("ArrowLeft");
      load(container, "/i.jpg");
      expect(src()).toBe("/i.jpg");

      press("Escape");
      expect(onClose).toHaveBeenCalledTimes(1);
    });

    it("takes a key pressed as soon as it is on screen, from the tile that opened it", () => {
      const images = createMockImages(1, 3);
      const onPageKey = vi.fn();
      // A layout effect of the host runs in the commit that shows the
      // viewer, before any passive effect
      const Host = ({ isOpen }: { isOpen: boolean }) => {
        useRatingHotkeys({ setRating: onPageKey });
        useLayoutEffect(() => {
          if (!isOpen) return;
          for (const key of ["d", "r", "4"]) {
            (document.activeElement ?? document.body).dispatchEvent(
              new KeyboardEvent("keydown", { key, bubbles: true })
            );
          }
        }, [isOpen]);
        return (
          <>
            <button>Tile</button>
            <Lightbox images={images} isOpen={isOpen} onClose={vi.fn()} />
          </>
        );
      };
      const { rerender } = render(<Host isOpen={false} />);
      const tile = screen.getByRole("button", { name: "Tile" });
      tile.focus();

      rerender(<Host isOpen={true} />);
      expect(screen.getByText("2 / 3")).toBeInTheDocument();
      expect(onPageKey).not.toHaveBeenCalled();

      rerender(<Host isOpen={false} />);
      expect(document.activeElement).toBe(tile);
    });

    it("A and D page like the arrows, and leave a focused select alone as they do", () => {
      const images = createMockImages(1, 3);
      const { container } = render(
        <Lightbox images={images} isOpen={true} onClose={vi.fn()} />
      );
      load(container, urlOf(images, 0));

      press("d");
      expect(screen.getByText("2 / 3")).toBeInTheDocument();
      press("a");
      expect(screen.getByText("1 / 3")).toBeInTheDocument();

      screen.getByRole("combobox").focus();
      press("d");
      expect(screen.getByText("1 / 3")).toBeInTheDocument();
    });
  });

  describe("device queries", () => {
    it("the arrows move to the portrait position when a phone turns upright", () => {
      const media = controlMatchMedia();
      try {
        render(
          <Lightbox
            images={createMockImages(1, 3)}
            initialIndex={0}
            isOpen={true}
            onClose={vi.fn()}
          />
        );
        const next = () => screen.getByRole("button", { name: "Next image" });
        expect(next().style.top).toBe("50%");

        // A matchMedia change event, with no window resize
        act(() =>
          media.set("(max-width: 768px) and (orientation: portrait)", true)
        );
        expect(next().style.top).toBe("62%");

        act(() =>
          media.set("(max-width: 768px) and (orientation: portrait)", false)
        );
        expect(next().style.top).toBe("50%");
      } finally {
        media.restore();
      }
    });

    it("adds no window resize or orientation listener", () => {
      const media = controlMatchMedia();
      const addSpy = vi.spyOn(window, "addEventListener");
      try {
        render(
          <Lightbox
            images={createMockImages(1, 3)}
            initialIndex={0}
            isOpen={false}
            onClose={vi.fn()}
          />
        );
        const events = addSpy.mock.calls.map(([type]) => type);
        expect(events).not.toContain("resize");
        expect(events).not.toContain("orientationchange");
      } finally {
        addSpy.mockRestore();
        media.restore();
      }
    });
  });

  describe("media element", () => {
    it("an mp4 image entry renders a video, not an img", () => {
      const images = createMockImages(1, 1);
      images[0] = {
        ...images[0],
        filePath: "/data/clip.mp4",
      } as ImageListItem;
      const { container } = render(
        <Lightbox
          images={images}
          initialIndex={0}
          isOpen={true}
          onClose={vi.fn()}
        />
      );

      const video = container.querySelector("video");
      expect(video).not.toBeNull();
      expect(video?.getAttribute("src")).toBe(urlOf(images, 0));
      expect(video?.hasAttribute("controls")).toBe(true);
      expect(video?.getAttribute("tabindex")).toBe("-1");
      expect(container.querySelector("img")).toBeNull();
    });

    it("an img fills the frame with object-contain", () => {
      const images = createMockImages(1, 1);
      const { container } = render(
        <Lightbox
          images={images}
          initialIndex={0}
          isOpen={true}
          onClose={vi.fn()}
        />
      );

      const img = container.querySelector("img");
      expect(img?.className).toContain("w-full");
      expect(img?.className).toContain("h-full");
      expect(img?.className).toContain("object-contain");
    });

    it("a video entry becomes visible on loadeddata", () => {
      const images = createMockImages(1, 1);
      images[0] = {
        ...images[0],
        filePath: "/data/clip.webm",
      } as ImageListItem;
      const { container } = render(
        <Lightbox
          images={images}
          initialIndex={0}
          isOpen={true}
          onClose={vi.fn()}
        />
      );

      const video = container.querySelector("video");
      if (!video) throw new Error("no video element");
      expect(video.style.opacity).toBe("0");
      fireEvent.loadedData(video);
      expect(video.style.opacity).toBe("1");
    });

    it("a video entry becomes visible on error", () => {
      const images = createMockImages(1, 1);
      images[0] = {
        ...images[0],
        filePath: "/data/clip.webm",
      } as ImageListItem;
      const { container } = render(
        <Lightbox
          images={images}
          initialIndex={0}
          isOpen={true}
          onClose={vi.fn()}
        />
      );

      const video = container.querySelector("video");
      if (!video) throw new Error("no video element");
      fireEvent.error(video);
      expect(video.style.opacity).toBe("1");
    });
  });

  describe("prefetch", () => {
    const created: Array<{
      src: string;
      decoding: string;
      fetchPriority: string;
    }> = [];
    const RealImage = globalThis.Image;

    beforeEach(() => {
      created.length = 0;
      class FakeImage {
        src = "";
        decoding = "";
        fetchPriority = "";
        constructor() {
          created.push(this);
        }
      }
      globalThis.Image = FakeImage as unknown as typeof Image;
    });

    afterEach(() => {
      globalThis.Image = RealImage;
      vi.unstubAllGlobals();
    });

    it("creates Image objects for the adjacent pages' URLs once the open image is in, and calls no fetch", () => {
      const fetchSpy = vi.fn().mockResolvedValue({});
      vi.stubGlobal("fetch", fetchSpy);
      const current = createMockImages(1, 1);
      const next = createMockImages(2, 2);
      const { container } = render(
        <Lightbox
          images={current}
          prefetchImages={next}
          initialIndex={0}
          isOpen={true}
          onClose={vi.fn()}
        />
      );
      expect(created).toHaveLength(0);
      load(container, urlOf(current, 0));

      expect(created.map((i) => i.src)).toEqual([
        urlOf(next, 0),
        urlOf(next, 1),
      ]);
      expect(created.every((i) => i.decoding === "async")).toBe(true);
      expect(created.every((i) => i.fetchPriority === "low")).toBe(true);
      expect(fetchSpy).not.toHaveBeenCalled();
    });

    it("prefetch skips video entries, whose file is the whole mp4", () => {
      const current = createMockImages(1, 1);
      const next = createMockImages(2, 2);
      const photo = must(next[0], "the photo");
      const video = {
        ...must(next[1], "the video"),
        filePath: "/data/clip.mp4",
      } as ImageListItem;
      const { container } = render(
        <Lightbox
          images={current}
          prefetchImages={[photo, video]}
          initialIndex={0}
          isOpen={true}
          onClose={vi.fn()}
        />
      );
      load(container, urlOf(current, 0));

      expect(created.map((i) => i.src)).toEqual([photo.paths.image]);
    });

    it("closing clears the prefetch images' src", () => {
      const current = createMockImages(1, 1);
      const next = createMockImages(2, 2);
      const { container, rerender } = render(
        <Lightbox
          images={current}
          prefetchImages={next}
          initialIndex={0}
          isOpen={true}
          onClose={vi.fn()}
        />
      );
      load(container, urlOf(current, 0));
      expect(created.length).toBe(2);

      rerender(
        <Lightbox
          images={current}
          prefetchImages={next}
          initialIndex={0}
          isOpen={false}
          onClose={vi.fn()}
        />
      );

      expect(created.map((i) => i.src)).toEqual(["", ""]);
    });

    it("loads the images around the open one, and keeps those still near as it moves", () => {
      const images = createMockImages(1, 6);
      const url = (index: number) => urlOf(images, index);
      const { container } = render(viewer({ images, initialIndex: 2 }));
      load(container, url(2));
      expect(created.map((i) => i.src)).toEqual([url(3), url(1), url(4)]);

      press("ArrowRight");
      load(container, url(3));
      // 3 and 1 are done with; 4 is kept, 2 and 5 are new
      expect(created.map((i) => i.src)).toEqual([
        "",
        "",
        url(4),
        url(2),
        url(5),
      ]);
    });
  });

  describe("download", () => {
    const realLocation = window.location;

    beforeEach(() => {
      Object.defineProperty(window, "location", {
        configurable: true,
        writable: true,
        value: { href: "" },
      });
    });

    afterEach(() => {
      Object.defineProperty(window, "location", {
        configurable: true,
        writable: true,
        value: realLocation,
      });
    });

    const renderOpen = () => {
      const base = createMockImages(1, 2);
      const images = base.map((image, i) => ({
        ...image,
        id: `img-${i}`,
        instanceId: "inst-b",
      }));
      render(
        <Lightbox
          images={images}
          initialIndex={0}
          isOpen={true}
          onClose={vi.fn()}
        />
      );
    };

    it("the Download button shows only with Can Download Files", async () => {
      vi.mocked(getMyPermissions).mockResolvedValue({
        permissions: permissions({ canDownloadFiles: false }),
      });
      renderOpen();
      await waitFor(() => expect(getMyPermissions).toHaveBeenCalled());
      expect(screen.queryByLabelText("Download image")).toBeNull();
    });

    it("shows the Download button with Can Download Files", async () => {
      vi.mocked(getMyPermissions).mockResolvedValue({
        permissions: permissions({ canDownloadFiles: true }),
      });
      renderOpen();
      expect(await screen.findByLabelText("Download image")).toBeTruthy();
    });

    it("Download posts the image's instance and navigates to the file", async () => {
      vi.mocked(getMyPermissions).mockResolvedValue({
        permissions: permissions({ canDownloadFiles: true }),
      });
      vi.mocked(apiPost).mockResolvedValue({
        download: { id: 31, status: "COMPLETED" },
      });
      renderOpen();

      fireEvent.click(await screen.findByLabelText("Download image"));

      await waitFor(() => {
        expect(window.location.href).toBe("/api/downloads/31/file");
      });
      expect(apiPost).toHaveBeenCalledWith("/downloads/image/img-0", {
        instanceId: "inst-b",
      });
    });
  });
});
