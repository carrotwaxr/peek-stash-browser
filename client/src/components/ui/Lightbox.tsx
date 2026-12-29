import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import type { ImageListItem } from "@peek/shared-types";
import {
  ChevronLeft,
  ChevronRight,
  Clock,
  Download,
  Heart,
  Info,
  Maximize,
  Minimize,
  Pause,
  Play,
  Plus,
  X,
} from "lucide-react";
import { useSwipeable } from "react-swipeable";
import { imageViewHistoryApi } from "../../api";
import {
  useIncrementOCounter,
  useUpdateFavorite,
  useUpdateRating,
} from "../../api/hooks";
import { useUserSettings } from "../../api/hooks/useUserSettings";
import { useFullscreen } from "../../hooks/useFullscreen";
import { useHoverCapable } from "../../hooks/useHoverCapable";
import { useImageDownload } from "../../hooks/useImageDownload";
import { useMediaQuery } from "../../hooks/useMediaQuery";
import { useShortcutScope } from "../../hooks/useShortcutScope";
import { imageKeyOf, imageSrcOf, isVideoImage } from "../../utils/imageMedia";
import { getImageTitle } from "../../utils/imageTitle";
import { targetOwnsKey } from "../../utils/keyTargets";
import { ratingSequence } from "../../utils/ratingSequence";
import LightboxStage from "./LightboxStage";
import MetadataDrawer from "./MetadataDrawer";

// Percentage of screen width on each side that triggers navigation on click
const EDGE_ZONE_PERCENT = 0.15;

// The images around the open one loaded ahead, by offset, nearest use first
const NEIGHBOUR_OFFSETS = [1, -1, 2];

const NO_IMAGES: ImageListItem[] = [];

interface Props {
  images: ImageListItem[];
  initialIndex?: number;
  isOpen: boolean;
  onClose: () => void;
  autoPlay?: boolean;
  onPageBoundary?: (direction: "next" | "prev") => boolean;
  totalCount?: number;
  pageOffset?: number;
  onIndexChange?: (index: number) => void;
  isPageTransitioning?: boolean;
  transitionKey?: number;
  prefetchImages?: ImageListItem[];
}

const Lightbox = ({
  images,
  initialIndex = 0,
  isOpen,
  onClose,
  autoPlay = false,
  onPageBoundary,
  totalCount,
  pageOffset = 0,
  onIndexChange,
  isPageTransitioning = false,
  transitionKey = 0,
  prefetchImages = NO_IMAGES,
}: Props) => {
  const [currentIndex, setCurrentIndex] = useState(initialIndex);
  const [isPlaying, setIsPlaying] = useState(false);
  // The image on screen: the last one that loaded. It stays while the next
  // one loads, across a page too.
  const [shownImage, setShownImage] = useState<ImageListItem | null>(null);
  const [intervalDuration, setIntervalDuration] = useState(5000); // Default 5 seconds

  // Rating, favorite, and O counter state for current image
  const [rating, setRating] = useState<number | null>(null);
  const [isFavorite, setIsFavorite] = useState(false);
  const [oCounter, setOCounter] = useState(0);
  const { mutateAsync: saveRating } = useUpdateRating();
  const { mutateAsync: saveFavorite } = useUpdateFavorite();
  const { mutate: pressO } = useIncrementOCounter();

  // New state for enhanced features
  const [controlsVisible, setControlsVisible] = useState(true);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const hasHoverCapability = useHoverCapable();
  // Mobile in portrait: the nav arrows sit lower, clear of the controls
  const isPortraitMobile = useMediaQuery(
    "(max-width: 768px) and (orientation: portrait)"
  );
  const { isFullscreen, toggleFullscreen, supportsFullscreen } = useFullscreen({
    autoOnLandscape: true,
    enabled: isOpen,
  });
  const {
    canDownload,
    downloading,
    download: downloadImage,
  } = useImageDownload(isOpen);
  const controlsTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // The dialog element: the root of the lightbox's keyboard scope
  const dialogRef = useRef<HTMLDivElement | null>(null);

  // Zoom/pan state
  const [zoomScale, setZoomScale] = useState(1);

  // Double-tap/double-click preference (from the settings query) and feedback
  const { data: userSettings } = useUserSettings();
  const doubleTapAction =
    userSettings?.settings.lightboxDoubleTapAction ?? "favorite";
  const [doubleTapFeedback, setDoubleTapFeedback] = useState<string | null>(
    null
  ); // "favorite_add" | "favorite_remove" | "o_counter" | "fullscreen" | null
  const lastTapTimeRef = useRef(0);
  const doubleTapFeedbackTimerRef = useRef<ReturnType<
    typeof setTimeout
  > | null>(null);
  const doubleTapGuardRef = useRef(0);

  // Opening, or the host naming an index (a page turned: transitionKey changes
  // even when the index is the same), sets the index in the same render, so
  // no frame and no report to the host carries the old one. Closing forgets
  // the image shown: each opening waits for its own.
  const [placed, setPlaced] = useState({ isOpen, initialIndex, transitionKey });
  if (
    placed.isOpen !== isOpen ||
    placed.initialIndex !== initialIndex ||
    placed.transitionKey !== transitionKey
  ) {
    setPlaced({ isOpen, initialIndex, transitionKey });
    if (isOpen) setCurrentIndex(initialIndex);
    else setShownImage(null);
  } else if (
    !isPageTransitioning &&
    images.length > 0 &&
    currentIndex >= images.length
  ) {
    // The page came back shorter (an image hidden, or out of the filter now)
    setCurrentIndex(images.length - 1);
  }

  // The image the viewer is on. None while a page loads: the index is the new
  // page's and the images are still the old one's, so a rating, a favorite or
  // a download would reach the wrong image.
  const activeImage = isPageTransitioning ? undefined : images[currentIndex];
  const activeId = activeImage?.id;
  const activeInstanceId = activeImage?.instanceId;
  const activeKey = activeImage ? imageKeyOf(activeImage) : null;
  const activeShown =
    activeKey !== null &&
    shownImage !== null &&
    imageKeyOf(shownImage) === activeKey;
  const activeKeyRef = useRef(activeKey);
  useEffect(() => {
    activeKeyRef.current = activeKey;
  }, [activeKey]);

  const handleShown = useCallback((image: ImageListItem) => {
    setShownImage(image);
    setZoomScale(1); // Every image starts unzoomed
  }, []);

  // The position, kept through a page turn: the new one shows with its page
  const position = totalCount
    ? `${pageOffset + currentIndex + 1} / ${totalCount}`
    : `${currentIndex + 1} / ${images.length}`;
  const [shownPosition, setShownPosition] = useState(position);
  if (!isPageTransitioning && shownPosition !== position) {
    setShownPosition(position);
  }

  // Notify parent of index changes (for syncing page on close)
  useEffect(() => {
    if (onIndexChange && isOpen) {
      onIndexChange(currentIndex);
    }
  }, [currentIndex, onIndexChange, isOpen]);

  // Auto-start slideshow if autoPlay is enabled
  useEffect(() => {
    if (isOpen && autoPlay) {
      setIsPlaying(true);
    } else if (!isOpen) {
      setIsPlaying(false);
    }
  }, [isOpen, autoPlay]);

  // Load the images around the open one, and those the host names from the
  // adjacent pages, ahead of use. They wait for the open image, which needs
  // the connections first. An Image loads at low priority and frees its
  // connection when done; an unread fetch body would hold it under
  // backpressure. A video entry is skipped: its file is the whole clip, which
  // an Image would download only to fail to decode it.
  const preloadsRef = useRef(new Map<string, HTMLImageElement>());
  useEffect(() => {
    if (!isOpen || !activeShown) return;
    const wanted = new Set(
      [
        ...NEIGHBOUR_OFFSETS.map((offset) => images[currentIndex + offset]),
        ...prefetchImages,
      ].flatMap((image) =>
        image && !isVideoImage(image) ? (imageSrcOf(image) ?? []) : []
      )
    );
    const preloads = preloadsRef.current;
    for (const [url, el] of preloads) {
      if (wanted.has(url)) continue;
      el.src = ""; // Cancels what is still loading
      preloads.delete(url);
    }
    for (const url of wanted) {
      if (preloads.has(url)) continue;
      const el = new Image();
      el.decoding = "async";
      el.fetchPriority = "low";
      el.src = url;
      preloads.set(url, el);
    }
  }, [isOpen, activeShown, images, currentIndex, prefetchImages]);
  useEffect(() => {
    if (!isOpen) return;
    const preloads = preloadsRef.current;
    return () => {
      preloads.forEach((el) => {
        el.src = "";
      });
      preloads.clear();
    };
  }, [isOpen]);

  // Navigation across the images and, through the host, their pages. While a
  // page loads there is nowhere to go from yet.
  const goToPrevious = useCallback(() => {
    if (isPageTransitioning) return;
    if (currentIndex > 0) {
      setCurrentIndex((prev) => prev - 1);
      return;
    }
    // The host turns the page and names the index; with none, wrap to the end
    if (onPageBoundary?.("prev")) return;
    setCurrentIndex(images.length - 1);
  }, [currentIndex, images.length, isPageTransitioning, onPageBoundary]);

  const goToNext = useCallback(() => {
    if (isPageTransitioning) return;
    if (currentIndex < images.length - 1) {
      setCurrentIndex((prev) => prev + 1);
      return;
    }
    if (onPageBoundary?.("next")) return;
    setCurrentIndex(0);
  }, [currentIndex, images.length, isPageTransitioning, onPageBoundary]);

  // Slideshow control
  const toggleSlideshow = useCallback(() => {
    setIsPlaying((prev) => !prev);
  }, []);

  // Handle rating change. The mutation shows it in every cached row of the
  // image (the list the lightbox opened from included) and puts it back
  // when the save fails.
  const handleRatingChange = useCallback(
    async (newRating: number | null) => {
      if (!activeImage) return;
      const savedKey = imageKeyOf(activeImage);

      const previousRating = rating;
      setRating(newRating);

      try {
        await saveRating({
          entityType: "image",
          entityId: activeImage.id,
          rating: newRating,
          instanceId: activeImage.instanceId,
        });
      } catch (error) {
        console.error("Failed to update image rating:", error);
        // The viewer may be on another image by now
        if (activeKeyRef.current === savedKey) setRating(previousRating);
      }
    },
    [activeImage, rating, saveRating]
  );

  // Handle favorite change
  const handleFavoriteChange = useCallback(
    async (newFavorite: boolean) => {
      if (!activeImage) return;
      const savedKey = imageKeyOf(activeImage);

      const previousFavorite = isFavorite;
      setIsFavorite(newFavorite);

      try {
        await saveFavorite({
          entityType: "image",
          entityId: activeImage.id,
          favorite: newFavorite,
          instanceId: activeImage.instanceId,
        });
      } catch (error) {
        console.error("Failed to update image favorite:", error);
        if (activeKeyRef.current === savedKey) setIsFavorite(previousFavorite);
      }
    },
    [activeImage, isFavorite, saveFavorite]
  );

  // The O count shown. The O writes (the button, Remove last O, the
  // double tap) put the server's count into every cached row of the image
  // themselves, so the host's images follow; the viewer writes no copy of
  // the image back, which could carry an older rating or favorite.
  const handleOCounterChange = useCallback((newCount: number) => {
    setOCounter(newCount);
  }, []);

  // Trigger double-tap/double-click action with visual feedback
  const triggerDoubleTapAction = useCallback(() => {
    // Debounce guard: on mobile, both onTap (manual double-tap detection) and
    // native onDoubleClick can fire for the same gesture, causing a double-toggle.
    // Block re-entry within 500ms.
    if (Date.now() - doubleTapGuardRef.current < 500) return;
    doubleTapGuardRef.current = Date.now();

    // The tap means the picture under it, so not while the next one loads
    if (!activeImage || !activeShown) return;

    // Clear any existing feedback timer
    if (doubleTapFeedbackTimerRef.current) {
      clearTimeout(doubleTapFeedbackTimerRef.current);
    }

    if (doubleTapAction === "o_counter") {
      const newCount = oCounter + 1;
      handleOCounterChange(newCount);
      pressO(
        { imageId: activeImage.id, instanceId: activeImage.instanceId },
        {
          onError: (err: unknown) => {
            console.error("Failed to increment O counter:", err);
          },
        }
      );
      setDoubleTapFeedback("o_counter");
    } else if (doubleTapAction === "fullscreen") {
      void toggleFullscreen();
      setDoubleTapFeedback("fullscreen");
    } else {
      const newFavoriteValue = !isFavorite;
      void handleFavoriteChange(newFavoriteValue);
      setDoubleTapFeedback(
        newFavoriteValue ? "favorite_add" : "favorite_remove"
      );
    }

    // Clear feedback after animation
    doubleTapFeedbackTimerRef.current = setTimeout(() => {
      setDoubleTapFeedback(null);
      doubleTapFeedbackTimerRef.current = null;
    }, 800);
  }, [
    activeImage,
    activeShown,
    doubleTapAction,
    oCounter,
    isFavorite,
    handleOCounterChange,
    pressO,
    handleFavoriteChange,
    toggleFullscreen,
  ]);

  // Desktop double-click handler on image container
  const handleDoubleClick = useCallback(
    (e: React.MouseEvent) => {
      // Only trigger in center zone (not edge navigation zones)
      const clickX = e.clientX;
      const screenWidth = window.innerWidth;
      const clickPercent = clickX / screenWidth;
      if (
        clickPercent < EDGE_ZONE_PERCENT ||
        clickPercent > 1 - EDGE_ZONE_PERCENT
      )
        return;

      triggerDoubleTapAction();
    },
    [triggerDoubleTapAction]
  );

  // Auto-hide controls after inactivity
  const showControls = useCallback(() => {
    setControlsVisible(true);
    if (controlsTimeoutRef.current) {
      clearTimeout(controlsTimeoutRef.current);
    }
    controlsTimeoutRef.current = setTimeout(() => {
      if (!drawerOpen) {
        setControlsVisible(false);
      }
    }, 3000);
  }, [drawerOpen]);

  // Exit fullscreen before closing lightbox (for all close triggers)
  const handleCloseWithFullscreenExit = useCallback(() => {
    // Exit browser fullscreen if active
    if (document.fullscreenElement) {
      document.exitFullscreen().catch(() => {
        // Ignore errors (e.g., if already exiting)
      });
    }
    onClose();
  }, [onClose]);

  // Reset auto-hide on mouse movement (desktop)
  const handleMouseMove = useCallback(() => {
    showControls();
  }, [showControls]);

  // Toggle controls on tap (mobile), with double-tap detection
  const handleTap = useCallback(
    ({ event }: { event: React.MouseEvent | TouchEvent | MouseEvent }) => {
      const now = Date.now();
      const timeSinceLastTap = now - lastTapTimeRef.current;
      lastTapTimeRef.current = now;

      if (timeSinceLastTap < 300) {
        // Double-tap detected — check if in center zone
        const tapX = "clientX" in event ? event.clientX : window.innerWidth / 2;
        const screenWidth = window.innerWidth;
        const tapPercent = tapX / screenWidth;
        if (
          tapPercent >= EDGE_ZONE_PERCENT &&
          tapPercent <= 1 - EDGE_ZONE_PERCENT
        ) {
          triggerDoubleTapAction();
          return;
        }
      }

      setControlsVisible((prev) => !prev);
    },
    [triggerDoubleTapAction]
  );

  const isZoomed = zoomScale > 1;

  // Swipe gesture handlers — disabled when zoomed in so pan gestures work
  const swipeHandlers = useSwipeable({
    onSwipedLeft: () => {
      if (!isZoomed) goToNext();
    },
    onSwipedRight: () => {
      if (!isZoomed) goToPrevious();
    },
    onSwipedUp: () => {
      if (!isZoomed) setDrawerOpen(true);
    },
    onSwipedDown: () => {
      if (isZoomed) return;
      if (drawerOpen) {
        setDrawerOpen(false);
      } else {
        handleCloseWithFullscreenExit();
      }
    },
    onTap: handleTap,
    delta: 50,
    preventScrollOnSwipe: !isZoomed,
    trackMouse: false,
  });

  // The image's rating, favorite and O count, from the host's row; a page
  // turn keeps the last ones until its image is in
  useEffect(() => {
    if (!activeImage) return;
    setRating(activeImage.rating100);
    setIsFavorite(activeImage.favorite);
    setOCounter(activeImage.oCounter);
  }, [activeImage]);

  // Records a view once the image has been on screen for 3 seconds (quick
  // paging counts none). By the image, not its row: a rating or favorite that
  // changes the row starts no second view.
  useEffect(() => {
    if (!isOpen || !activeShown) return;
    if (activeId === undefined || activeInstanceId === undefined) return;
    const timer = setTimeout(() => {
      imageViewHistoryApi
        .recordView(activeId, activeInstanceId)
        .catch((err: unknown) => {
          console.error("Failed to record image view:", err);
        });
    }, 3000);
    return () => clearTimeout(timer);
  }, [isOpen, activeShown, activeId, activeInstanceId]);

  // The slideshow counts from when the image shows, so a slow one gets its
  // full time on screen
  useEffect(() => {
    if (!isPlaying || !activeShown) return;
    const timer = setTimeout(goToNext, intervalDuration);
    return () => clearTimeout(timer);
  }, [isPlaying, activeShown, intervalDuration, goToNext]);

  // Keyboard: while open the lightbox is a modal overlay scope, so it takes
  // every key and nothing behind it (the page's own r-then-number rating, g
  // navigation) runs. r then 1-5, 0 or f rates or favorites the image.
  const hasImages = isOpen && images.length > 0;
  const withControls =
    (action: () => void): (() => void) =>
    () => {
      action();
      showControls();
    };
  // A and D are Left and Right for the left hand: like them, they leave a
  // focused slider or select alone
  const asArrow =
    (arrow: "left" | "right", action: () => void) => (event: KeyboardEvent) => {
      if (targetOwnsKey(event.target, arrow)) return false;
      withControls(action)();
      return true;
    };
  useShortcutScope({
    layer: "overlay",
    enabled: hasImages,
    root: () => dialogRef.current,
    keys: {
      esc: withControls(() => {
        if (drawerOpen) {
          setDrawerOpen(false);
        } else {
          handleCloseWithFullscreenExit();
        }
      }),
      left: withControls(goToPrevious),
      right: withControls(goToNext),
      a: asArrow("left", goToPrevious),
      d: asArrow("right", goToNext),
      space: withControls(toggleSlideshow),
      i: withControls(() => setDrawerOpen((prev) => !prev)),
      f: withControls(() => void toggleFullscreen()),
    },
    sequences: {
      r: ratingSequence(
        (newRating) => void handleRatingChange(newRating),
        () => void handleFavoriteChange(!isFavorite)
      ),
    },
  });

  // Focus moves into the dialog when it opens (its keys act while focus is
  // inside it), in the commit that shows it so its first key is its own, and
  // back to where it was when it closes
  const returnFocusRef = useRef<HTMLElement | null>(null);
  useLayoutEffect(() => {
    if (!hasImages) return;
    returnFocusRef.current =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;
    dialogRef.current?.focus({ preventScroll: true });
  }, [hasImages]);
  useEffect(() => {
    if (!hasImages) return;
    return () => {
      const previous = returnFocusRef.current;
      if (previous?.isConnected) previous.focus({ preventScroll: true });
    };
  }, [hasImages]);

  // Cleanup timers
  useEffect(() => {
    return () => {
      if (controlsTimeoutRef.current) {
        clearTimeout(controlsTimeoutRef.current);
      }
      if (doubleTapFeedbackTimerRef.current) {
        clearTimeout(doubleTapFeedbackTimerRef.current);
      }
    };
  }, []);

  // Prevent body scroll when lightbox is open
  useEffect(() => {
    if (isOpen) {
      document.body.style.overflow = "hidden";
    } else {
      document.body.style.overflow = "";
    }

    return () => {
      document.body.style.overflow = "";
    };
  }, [isOpen]);

  if (!hasImages) return null;

  // While a page loads, the title and details stay those of the image on
  // screen
  const describedImage = activeImage ?? shownImage;
  const imageTitle = describedImage ? getImageTitle(describedImage) : null;

  // Handle backdrop click - edge zones navigate, center does nothing
  // Left 15% = previous, right 15% = next, center = no action
  const handleBackdropClick = (e: React.MouseEvent) => {
    // Close drawer if open
    if (drawerOpen) {
      setDrawerOpen(false);
      return;
    }

    // Calculate click position as percentage of screen width
    const clickX = e.clientX;
    const screenWidth = window.innerWidth;
    const clickPercent = clickX / screenWidth;

    if (clickPercent < EDGE_ZONE_PERCENT) {
      goToPrevious();
    } else if (clickPercent > 1 - EDGE_ZONE_PERCENT) {
      goToNext();
    }
    // Center clicks do nothing - user must use X button or Esc to close
  };

  return (
    <div
      ref={dialogRef}
      role="dialog"
      aria-modal="true"
      aria-label="Image viewer"
      tabIndex={-1}
      className="fixed inset-0 z-50 flex items-center justify-center outline-none"
      style={{
        backgroundColor: "rgba(0, 0, 0, 0.95)",
      }}
      onMouseMove={handleMouseMove}
      onClick={handleBackdropClick}
    >
      {/* Top controls bar - single row on desktop, wraps on mobile */}
      <div
        className={`absolute top-4 left-4 right-4 z-50 flex flex-wrap justify-between items-center gap-2 transition-opacity duration-300 ${
          controlsVisible ? "opacity-100" : "opacity-0 pointer-events-none"
        }`}
      >
        {/* Left side - Slideshow controls */}
        <div className="flex items-center gap-2">
          {/* Play/Pause slideshow */}
          <button
            onClick={(e) => {
              e.stopPropagation();
              toggleSlideshow();
            }}
            className="p-2 rounded-full transition-colors"
            style={{
              backgroundColor: "rgba(0, 0, 0, 0.5)",
              color: "var(--text-primary)",
            }}
            aria-label={isPlaying ? "Pause slideshow" : "Play slideshow"}
          >
            {isPlaying ? <Pause size={20} /> : <Play size={20} />}
          </button>

          {/* Interval selector */}
          <div
            className="flex items-center gap-2 px-3 py-2 rounded-lg"
            style={{
              backgroundColor: "rgba(0, 0, 0, 0.5)",
              color: "var(--text-primary)",
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <Clock size={16} />
            <select
              value={intervalDuration}
              onChange={(e) => {
                setIntervalDuration(Number(e.target.value));
              }}
              className="bg-transparent border-0 outline-none cursor-pointer text-sm"
              style={{ color: "var(--text-primary)" }}
            >
              <option
                value={2000}
                style={{
                  backgroundColor: "var(--bg-primary)",
                  color: "var(--text-primary)",
                }}
              >
                2s
              </option>
              <option
                value={3000}
                style={{
                  backgroundColor: "var(--bg-primary)",
                  color: "var(--text-primary)",
                }}
              >
                3s
              </option>
              <option
                value={5000}
                style={{
                  backgroundColor: "var(--bg-primary)",
                  color: "var(--text-primary)",
                }}
              >
                5s
              </option>
              <option
                value={10000}
                style={{
                  backgroundColor: "var(--bg-primary)",
                  color: "var(--text-primary)",
                }}
              >
                10s
              </option>
              <option
                value={15000}
                style={{
                  backgroundColor: "var(--bg-primary)",
                  color: "var(--text-primary)",
                }}
              >
                15s
              </option>
            </select>
          </div>
        </div>

        {/* Right side - Lightbox controls */}
        <div className="flex items-center gap-2">
          {/* Info button */}
          <button
            onClick={(e) => {
              e.stopPropagation();
              setDrawerOpen(true);
            }}
            className="p-2 rounded-full transition-colors"
            style={{
              backgroundColor: "rgba(0, 0, 0, 0.5)",
              color: "var(--text-primary)",
            }}
            aria-label="Show image info"
          >
            <Info size={24} />
          </button>

          {/* Download button (Can Download Files) */}
          {canDownload && describedImage && (
            <button
              onClick={(e) => {
                e.stopPropagation();
                if (!activeImage) return;
                void downloadImage({
                  id: activeImage.id,
                  instanceId: activeImage.instanceId,
                });
              }}
              disabled={downloading}
              className="p-2 rounded-full transition-colors disabled:opacity-50"
              style={{
                backgroundColor: "rgba(0, 0, 0, 0.5)",
                color: "var(--text-primary)",
              }}
              aria-label="Download image"
              title={downloading ? "Starting download..." : "Download"}
            >
              <Download size={24} />
            </button>
          )}

          {/* Fullscreen button */}
          {supportsFullscreen && (
            <button
              onClick={(e) => {
                e.stopPropagation();
                void toggleFullscreen();
              }}
              className="p-2 rounded-full transition-colors"
              style={{
                backgroundColor: "rgba(0, 0, 0, 0.5)",
                color: "var(--text-primary)",
              }}
              aria-label={isFullscreen ? "Exit fullscreen" : "Enter fullscreen"}
            >
              {isFullscreen ? <Minimize size={24} /> : <Maximize size={24} />}
            </button>
          )}

          {/* Close button */}
          <button
            onClick={handleCloseWithFullscreenExit}
            className="p-2 rounded-full transition-colors"
            style={{
              backgroundColor: "rgba(0, 0, 0, 0.5)",
              color: "var(--text-primary)",
            }}
            aria-label="Close lightbox"
          >
            <X size={24} />
          </button>
        </div>
      </div>

      {/* Image counter - bottom left */}
      <div
        className={`absolute bottom-4 left-4 z-50 px-4 py-2 rounded-lg text-lg font-medium transition-opacity duration-300 ${
          controlsVisible ? "opacity-100" : "opacity-0 pointer-events-none"
        }`}
        style={{
          backgroundColor: "rgba(0, 0, 0, 0.5)",
          color: "var(--text-primary)",
        }}
      >
        {shownPosition}
      </div>

      {/* Previous button - show if multiple images OR if cross-page navigation available */}
      {(images.length > 1 || (totalCount && totalCount > images.length)) && (
        <button
          onClick={(e) => {
            e.stopPropagation();
            goToPrevious();
          }}
          className={`absolute left-4 transform -translate-y-1/2 z-50 p-3 rounded-full transition-all duration-300 ${
            controlsVisible ? "opacity-100" : "opacity-0 pointer-events-none"
          }`}
          style={{
            top: isPortraitMobile ? "62%" : "50%",
            backgroundColor: "rgba(0, 0, 0, 0.5)",
            color: "var(--text-primary)",
          }}
          aria-label="Previous image"
        >
          <ChevronLeft size={32} />
        </button>
      )}

      {/* Next button - show if multiple images OR if cross-page navigation available */}
      {(images.length > 1 || (totalCount && totalCount > images.length)) && (
        <button
          onClick={(e) => {
            e.stopPropagation();
            goToNext();
          }}
          className={`absolute right-4 transform -translate-y-1/2 z-50 p-3 rounded-full transition-all duration-300 ${
            controlsVisible ? "opacity-100" : "opacity-0 pointer-events-none"
          }`}
          style={{
            top: isPortraitMobile ? "62%" : "50%",
            backgroundColor: "rgba(0, 0, 0, 0.5)",
            color: "var(--text-primary)",
          }}
          aria-label="Next image"
        >
          <ChevronRight size={32} />
        </button>
      )}

      {/* Image container - swipe handlers here so they don't block button taps on letterbox areas */}
      <div
        {...swipeHandlers}
        className={`relative flex items-center justify-center ${isFullscreen ? "w-screen h-screen" : "w-[90vw] h-[90vh]"}`}
        onClick={(e) => e.stopPropagation()}
        onDoubleClick={handleDoubleClick}
      >
        <LightboxStage
          target={activeImage ?? null}
          shown={shownImage}
          onShown={handleShown}
          onZoomChange={setZoomScale}
        />

        {/* Double-tap/double-click visual feedback */}
        {doubleTapFeedback && (
          <div
            className="absolute inset-0 flex items-center justify-center pointer-events-none z-50"
            key={Date.now()}
          >
            <div
              className={`rounded-full bg-white/20 p-6 ${
                doubleTapFeedback === "favorite_add"
                  ? "animate-heart-pop"
                  : doubleTapFeedback === "favorite_remove"
                    ? "animate-heart-shrink"
                    : "animate-ping-once"
              }`}
            >
              {doubleTapFeedback === "favorite_add" ? (
                <Heart size={48} className="text-red-500 fill-red-500" />
              ) : doubleTapFeedback === "favorite_remove" ? (
                <Heart size={48} className="text-white/70" />
              ) : doubleTapFeedback === "fullscreen" ? (
                <Maximize size={48} className="text-white" />
              ) : (
                <div className="flex items-center gap-1 text-white text-3xl font-bold">
                  <Plus size={32} />
                  <span>O</span>
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Image title */}
      {imageTitle && (
        <div
          className={`absolute bottom-4 left-1/2 transform -translate-x-1/2 z-50 px-4 py-2 rounded-lg text-center max-w-[80vw] transition-opacity duration-300 ${
            controlsVisible ? "opacity-100" : "opacity-0 pointer-events-none"
          }`}
          style={{
            backgroundColor: "rgba(0, 0, 0, 0.5)",
            color: "var(--text-primary)",
          }}
        >
          {imageTitle}
        </div>
      )}

      {/* Keyboard hints - only show on devices with hover capability (not touch-only) */}
      {hasHoverCapability && (
        <div
          className={`absolute bottom-4 right-4 z-50 px-3 py-2 rounded-lg text-xs transition-opacity duration-300 ${
            controlsVisible ? "opacity-100" : "opacity-0 pointer-events-none"
          }`}
          style={{
            backgroundColor: "rgba(0, 0, 0, 0.5)",
            color: "var(--text-muted)",
          }}
        >
          <div>← → or A D Navigate</div>
          <div>Space Slideshow</div>
          <div>i Info • f Fullscreen</div>
          <div>Esc Close</div>
        </div>
      )}

      {/* Metadata Drawer */}
      <MetadataDrawer
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        image={describedImage}
        rating={rating}
        isFavorite={isFavorite}
        oCounter={oCounter}
        onRatingChange={(newRating) => void handleRatingChange(newRating)}
        onFavoriteChange={(newFavorite) =>
          void handleFavoriteChange(newFavorite)
        }
        onOCounterChange={handleOCounterChange}
      />
    </div>
  );
};

export default Lightbox;
