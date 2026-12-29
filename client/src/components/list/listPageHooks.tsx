/**
 * The list pages' own hooks (`ListPageConfig.usePage`): what a page adds to
 * the shared list page, its wall's click and the Images lightbox.
 */
import {
  useCallback,
  useEffect,
  useImperativeHandle,
  useMemo,
  useState,
} from "react";
import { useNavigate } from "react-router-dom";
import type { ImageFilterInput, ImageListItem } from "@peek/shared-types";
import { skipToken, useQuery, useQueryClient } from "@tanstack/react-query";
import { ApiError } from "../../api/client";
import { imageListQuery } from "../../api/hooks/useImages";
import { isLibraryInitializing } from "../../api/hooks/useLibraryReady";
import { type LibrarySearchParams, libraryApi } from "../../api/library";
import { queryKeys } from "../../api/queryKeys";
import { useConfig } from "../../contexts/ConfigContext";
import {
  type LightboxPosition,
  type PageChangeOptions,
  usePaginatedLightbox,
} from "../../hooks/usePaginatedLightbox";
import { API_PATH } from "../../utils/basePath";
import { makeCompositeKey, parseCompositeKey } from "../../utils/compositeKey";
import { getEntityPath } from "../../utils/entityLinks";
import { buildImageFilter } from "../../utils/filterConfig";
import Lightbox from "../ui/Lightbox";
import type {
  CardHandlers,
  ListPageData,
  ListPageExtras,
} from "./listPageConfigs";
import { LIST_SOURCES, type ListRow, pickPage } from "./listSources";

/** Galleries: a wall tile opens its gallery (the cards link there themselves) */
export function useGalleryListPage(): ListPageExtras {
  const navigate = useNavigate();
  const { hasMultipleInstances } = useConfig();
  const onItemClick = useCallback(
    (gallery: ListRow) => {
      void navigate(getEntityPath("gallery", gallery, hasMultipleInstances), {
        state: { fromPageTitle: "Galleries" },
      });
    },
    [navigate, hasMultipleInstances]
  );
  const cardHandlers = useMemo<CardHandlers>(
    () => ({ onItemClick }),
    [onItemClick]
  );
  return { cardHandlers };
}

/** An image's "id:instanceId" key: two servers can hold the same id */
const imageKey = (image: { id?: unknown; instanceId?: unknown }) =>
  makeCompositeKey(String(image.id), image.instanceId as string | undefined);

const sameImage = (
  a: { id?: unknown; instanceId?: unknown },
  b: { id?: unknown; instanceId?: unknown }
) => imageKey(a) === imageKey(b);

/** A path the server sent, or undefined for none or an empty one */
const sentPath = (path: string | null | undefined): string | undefined =>
  path == null || path === "" ? undefined : path;

/** The viewer's image: its source and preview fall back to the image's
 * proxy route when the server sent none */
const viewerImage = (img: ImageListItem): ImageListItem => {
  // The server serves an image only from the instance it names
  const instanceQuery = img.instanceId
    ? `?instanceId=${encodeURIComponent(img.instanceId)}`
    : "";
  const proxied = (kind: string) =>
    `${API_PATH}/proxy/image/${img.id}/${kind}${instanceQuery}`;
  return {
    ...img,
    paths: {
      image: sentPath(img.paths.image) ?? proxied("image"),
      preview:
        sentPath(img.paths.preview) ?? sentPath(img.paths.thumbnail) ?? null,
      thumbnail: sentPath(img.paths.thumbnail) ?? proxied("thumbnail"),
    },
  };
};

/**
 * A reader of one image by its "id:instanceId", through the Images list on
 * its own instance and within the list's locked filter (a detail tab's
 * entity), so the viewer's exclusions apply, an image outside the tab is
 * none, and the rating, favorite and O count are the viewer's; null for an
 * image they cannot see there
 */
const imageReader =
  (lockedFilter: ImageFilterInput) =>
  async (key: string, signal: AbortSignal): Promise<ImageListItem | null> => {
    const { id, instanceId } = parseCompositeKey(key);
    const imageFilter: ImageFilterInput = {
      ...lockedFilter,
      ...(instanceId ? { instance_id: instanceId } : {}),
    };
    try {
      const { findImages } = await libraryApi.findImages(
        {
          ids: [String(id)],
          ...(Object.keys(imageFilter).length > 0
            ? { image_filter: imageFilter }
            : {}),
        },
        signal
      );
      return findImages.images.find((image) => imageKey(image) === key) ?? null;
    } catch (error) {
      // The server refuses an id that is not one (a mangled link): no image
      if (error instanceof ApiError && error.status === 400) return null;
      throw error;
    }
  };

/**
 * The last viewer position of each list a host can resume (a gallery's
 * images), by the list's query without its page. In memory only: it lasts
 * across the app's pages and is gone after a reload.
 */
const viewerPositions = new Map<string, LightboxPosition>();

/** What a host asked of the viewer, waiting for the page's rows */
type HostOpen =
  | { kind: "open"; index: number; autoPlay: boolean }
  | { kind: "resume" };

type ImagesResponse = {
  findImages?: { images?: ListRow[] } & Record<string, unknown>;
} & Record<string, unknown>;

/**
 * Images: a card or wall tile opens the lightbox (a history entry naming
 * the image, so Back closes it), which pages across the list by the list's
 * own page and page size (a page turned from the lightbox replaces the
 * entry); a card's O, rating and favorite change the image on its instance
 * in the cached page. An `image` param naming an image not on the loaded
 * page (a link to it) reads that image by id and shows it alone; a detail
 * page's tab reads it within its locked entity, so an image outside the tab
 * is dropped as no longer available.
 */
export function useImageListPage({
  listState,
  items,
  count,
  request,
  error,
  loading,
  lightboxRef,
  lockedFilters,
}: ListPageData): ListPageExtras {
  const queryClient = useQueryClient();
  const { page, perPage, setPage, listKeyWithoutPage } = listState;
  // An address's image beyond the page is read within the page's locked
  // filter (a detail tab's entity; none on the Images page)
  const readImage = useMemo(
    () => imageReader(lockedFilters ? buildImageFilter(lockedFilters) : {}),
    [lockedFilters]
  );
  // The image it finds goes into the query cache under its own detail key,
  // so the viewer's rating, favorite and O writes patch it like every row
  const fetchImage = useCallback(
    async (key: string, signal: AbortSignal) => {
      const image = await readImage(key, signal);
      if (image) {
        queryClient.setQueryData(
          queryKeys.images.detail(image.instanceId, image.id),
          image
        );
      }
      return image;
    },
    [readImage, queryClient]
  );

  const turnPage = useCallback(
    (next: number, options?: PageChangeOptions) =>
      setPage(next, { history: options?.replace ? "replace" : "push" }),
    [setPage]
  );
  // An adjacent page, read ahead into the query cache under the list's own
  // key: turning to it from the lightbox then finds it there
  const fetchPage = useCallback(
    async (adjacent: number): Promise<{ images: ImageListItem[] }> => {
      if (!request) return { images: [] };
      const params = {
        ...request,
        filter: { ...(request.filter as object | undefined), page: adjacent },
      } as LibrarySearchParams<"image">;
      const data = await queryClient.ensureQueryData(imageListQuery(params));
      const rows = pickPage(LIST_SOURCES.image, data).items;
      return { images: (rows as unknown as ImageListItem[]).map(viewerImage) };
    },
    [queryClient, request]
  );
  // Remember where the viewer is, for a host that can resume it
  const resumable = lightboxRef != null;
  const onPosition = useCallback(
    (position: LightboxPosition) => {
      if (resumable) viewerPositions.set(listKeyWithoutPage, position);
    },
    [resumable, listKeyWithoutPage]
  );
  // The open image is in the URL (`image`, which the list's setters keep)
  const lightbox = usePaginatedLightbox({
    perPage,
    totalCount: count,
    externalPage: page,
    onExternalPageChange: turnPage,
    images: items,
    // An `image` param waits for this request's own rows (not a
    // placeholder's), and a failed page drops nothing
    ready: !loading && !error,
    fetchImage,
    fetchPage,
    onPosition,
  });
  const { openLightbox, consumePendingLightboxIndex, failPendingPage } =
    lightbox;
  // A host (a gallery's Play Slideshow and its E key) opens the viewer from
  // outside. It may ask before the page's rows are in (it opened the tab),
  // and it opens after the lightbox has followed the URL, which on mount
  // closes it.
  const [hostOpen, setHostOpen] = useState<HostOpen | null>(null);
  useImperativeHandle(
    lightboxRef,
    () => ({
      open: (index, autoPlay = false) =>
        setHostOpen({ kind: "open", index, autoPlay }),
      resume: () => setHostOpen({ kind: "resume" }),
    }),
    []
  );
  useEffect(() => {
    if (hostOpen === null || loading) return;
    if (error) {
      // Nothing to open: a later page must not open the viewer by surprise
      setHostOpen(null);
      return;
    }
    if (hostOpen.kind === "open") {
      setHostOpen(null);
      if (items.length > 0) openLightbox(hostOpen.index, hostOpen.autoPlay);
      return;
    }
    const last = viewerPositions.get(listKeyWithoutPage);
    const target = last?.page ?? 1;
    if (page !== target) {
      // Its rows come next, and the effect runs again with them
      setPage(target, { history: "replace" });
      return;
    }
    if (items.length === 0 && page > 1) {
      // The list got shorter than the page it was on: from the start
      viewerPositions.delete(listKeyWithoutPage);
      setPage(1, { history: "replace" });
      return;
    }
    setHostOpen(null);
    if (items.length === 0) return;
    // The image may have moved within its page, or left it
    const found = last
      ? items.findIndex((row) => imageKey(row) === last.image)
      : 0;
    openLightbox(
      found >= 0 ? found : Math.min(last?.index ?? 0, items.length - 1)
    );
  }, [
    hostOpen,
    loading,
    error,
    items,
    page,
    setPage,
    listKeyWithoutPage,
    openLightbox,
  ]);

  // A crossing's page that fails leaves the list with no rows until the
  // lightbox returns to its page: the open lightbox keeps the last rows
  const [lastRows, setLastRows] = useState(items);
  if (items.length > 0 && items !== lastRows) setLastRows(items);
  const lightboxRows =
    lightbox.lightboxOpen && !!error && items.length === 0 ? lastRows : items;

  // A page turned from the lightbox opens at its first or last image once
  // the page's images arrive; if the page fails, the lightbox goes back to
  // the image it left (a first sync's 503 is loading, not a failure)
  useEffect(() => {
    if (!error && !loading) consumePendingLightboxIndex();
  }, [items, error, loading, consumePendingLightboxIndex]);
  useEffect(() => {
    if (error && !isLibraryInitializing(error)) failPendingPage(error);
  }, [error, failPendingPage]);

  const onItemClick = useCallback(
    (image: ListRow) => {
      const index = items.findIndex((row) => sameImage(row, image));
      openLightbox(index >= 0 ? index : 0);
    },
    [items, openLightbox]
  );

  // The cached page with the rows `update` returns. The image is (id,
  // instance): two servers can hold the same id.
  const updateCachedPage = useCallback(
    (update: (rows: ListRow[]) => ListRow[]) => {
      if (!request) return;
      queryClient.setQueryData<ImagesResponse>(
        LIST_SOURCES.image.listKey(request),
        (old) => {
          const found = old?.findImages;
          if (!old || !found?.images) return old;
          return {
            ...old,
            findImages: { ...found, images: update(found.images) },
          };
        }
      );
    },
    [queryClient, request]
  );

  const updateImageInCache = useCallback(
    (imageId: string, instanceId: string, updates: Record<string, unknown>) => {
      const target = makeCompositeKey(imageId, instanceId);
      updateCachedPage((rows) =>
        rows.map((row) =>
          imageKey(row) === target ? { ...row, ...updates } : row
        )
      );
    },
    [updateCachedPage]
  );

  const onOCounterChange = useCallback(
    (imageId: string, newCount: number, instanceId: string) =>
      updateImageInCache(imageId, instanceId, { oCounter: newCount }),
    [updateImageInCache]
  );
  const cardHandlers = useMemo<CardHandlers>(
    () => ({ onItemClick, onOCounterChange }),
    [onItemClick, onOCounterChange]
  );

  // The viewer's source and preview, each falling back to the image's proxy
  // route when the server sent none
  const lightboxImages = useMemo(
    () => (lightboxRows as unknown as ImageListItem[]).map(viewerImage),
    [lightboxRows]
  );
  // The image shown alone, as the cache holds it now (the read put it
  // there): the viewer's writes patch it, so it never shows an old value
  const { soloImage } = lightbox;
  const soloKey = soloImage ? imageKey(soloImage) : null;
  const { data: cachedSolo } = useQuery({
    queryKey: queryKeys.images.detail(soloImage?.instanceId, soloImage?.id),
    queryFn: soloKey ? ({ signal }) => readImage(soloKey, signal) : skipToken,
    staleTime: Infinity,
  });
  const shownSolo = soloImage ? (cachedSolo ?? soloImage) : null;
  const soloImages = useMemo(
    () => (shownSolo ? [viewerImage(shownSolo)] : null),
    [shownSolo]
  );

  const after = soloImages ? (
    // An address's image from beyond the loaded page, alone: no paging
    <Lightbox
      isOpen={lightbox.lightboxOpen}
      images={soloImages}
      initialIndex={0}
      autoPlay={lightbox.lightboxAutoPlay}
      onClose={lightbox.closeLightbox}
      transitionKey={lightbox.transitionKey}
    />
  ) : lightboxRows.length > 0 ? (
    <Lightbox
      isOpen={lightbox.lightboxOpen}
      images={lightboxImages}
      initialIndex={lightbox.lightboxIndex}
      autoPlay={lightbox.lightboxAutoPlay}
      onClose={lightbox.closeLightbox}
      // Cross-page navigation, by the list's page and page size
      onPageBoundary={lightbox.onPageBoundary}
      totalCount={count}
      pageOffset={(page - 1) * perPage}
      onIndexChange={lightbox.onIndexChange}
      isPageTransitioning={lightbox.isPageTransitioning}
      prefetchImages={lightbox.prefetchImages}
      transitionKey={lightbox.transitionKey}
    />
  ) : null;

  // The open lightbox covers the list: a failed page is its toast, not the
  // error page (which would unmount it)
  return { cardHandlers, after, holdsPage: lightbox.lightboxOpen };
}
