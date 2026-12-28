import { useEffect, useState } from "react";
import type { ImageListItem } from "@peek/shared-types";
import { TransformComponent, TransformWrapper } from "react-zoom-pan-pinch";
import { imageKeyOf, imageSrcOf, isVideoImage } from "../../utils/imageMedia";
import { getImageTitle } from "../../utils/imageTitle";

/** How long a wait may last before the spinner shows: a cached or prefetched
 * image needs none, and a spinner for a few frames is a flash of its own */
const SPINNER_DELAY_MS = 300;

/** The spinner, once a wait has lasted long enough to say so */
const DelayedSpinner = () => {
  const [due, setDue] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setDue(true), SPINNER_DELAY_MS);
    return () => clearTimeout(timer);
  }, []);
  if (!due) return null;
  return (
    <div
      className="absolute inset-0 z-10 flex items-center justify-center pointer-events-none"
      style={{ color: "var(--text-primary)" }}
    >
      <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-current" />
    </div>
  );
};

interface LayerProps {
  image: ImageListItem;
  visible: boolean;
  /** Another layer is on screen while this one loads */
  covered: boolean;
  onReady: () => void;
  onZoomChange: (scale: number) => void;
}

/** One image or video entry, with its own zoom, so each starts at 1 */
const Layer = ({
  image,
  visible,
  covered,
  onReady,
  onZoomChange,
}: LayerProps) => {
  const [scale, setScale] = useState(1);
  const media = {
    src: imageSrcOf(image),
    className: "w-full h-full object-contain",
    style: { opacity: visible ? 1 : 0 },
    // An image that fails is as ready as it gets: the viewer moves on to it
    onError: onReady,
  };
  return (
    <div
      className={`absolute inset-0 flex items-center justify-center ${visible ? "" : "pointer-events-none"}`}
      aria-hidden={covered || undefined}
    >
      {/* Video entries play in a plain <video>; the zoom wrapper is for images only */}
      {isVideoImage(image) ? (
        <video
          {...media}
          controls
          loop
          playsInline
          muted
          tabIndex={-1}
          onLoadedData={onReady}
        />
      ) : (
        <TransformWrapper
          initialScale={1}
          minScale={1}
          maxScale={5}
          doubleClick={{ disabled: true }}
          onTransformed={(_ref, state) => {
            setScale(state.scale);
            onZoomChange(state.scale);
          }}
          panning={{ disabled: scale <= 1 }}
          wheel={{ step: 0.2 }}
        >
          <TransformComponent
            wrapperStyle={{ width: "100%", height: "100%" }}
            contentStyle={{
              width: "100%",
              height: "100%",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            {/* Decoded with the paint that shows it: an async decode of a
                large image would leave a blank frame at the swap */}
            <img
              {...media}
              alt={getImageTitle(image) ?? undefined}
              decoding="sync"
              onLoad={onReady}
            />
          </TransformComponent>
        </TransformWrapper>
      )}
    </div>
  );
};

interface Props {
  /** The image to show; null while its page loads */
  target: ImageListItem | null;
  /** The image on screen: the last one that loaded; null for none yet */
  shown: ImageListItem | null;
  /** The target has loaded: the host makes it the shown one */
  onShown: (image: ImageListItem) => void;
  onZoomChange: (scale: number) => void;
}

/**
 * The lightbox's picture. The image on screen stays until the next one has
 * loaded, then the two swap in one paint, so turning an image or a page never
 * blanks the viewer. Each image is its own element, keyed by the image: its
 * load event can only ever speak for itself, whenever it comes.
 */
const LightboxStage = ({ target, shown, onShown, onZoomChange }: Props) => {
  const shownKey = shown && imageKeyOf(shown);
  const targetKey = target && imageKeyOf(target);
  const layers: ImageListItem[] = [];
  if (shown) layers.push(shown);
  if (target && targetKey !== shownKey) layers.push(target);

  return (
    <>
      {layers.map((image) => {
        const key = imageKeyOf(image);
        const visible = key === shownKey;
        return (
          <Layer
            key={key}
            image={image}
            visible={visible}
            covered={!visible && shown !== null}
            onReady={() => {
              if (!visible) onShown(image);
            }}
            onZoomChange={(scale) => {
              if (visible) onZoomChange(scale);
            }}
          />
        );
      })}
      {(targetKey === null || targetKey !== shownKey) && <DelayedSpinner />}
    </>
  );
};

export default LightboxStage;
