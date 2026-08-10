"use client";

import { useRef, useState } from "react";
import type { CropBox } from "@/lib/types";

const MIN_SIZE = 0.08;

/**
 * Crops the dish out of a photographed page. Claude proposes the rectangle;
 * this is where you correct it, because the model's box is right often enough
 * to be worth offering and wrong often enough that accepting it blind would
 * fill the book with cropped page corners.
 *
 * Everything is held as fractions of the image, so the box means the same
 * thing on a phone as on a laptop, and the crop happens at the photo's full
 * resolution regardless of how small it was drawn on screen.
 */
export default function CropAdjuster({
  dataUrl,
  initialBox,
  onUse,
  onSkip,
  busy = false,
}: {
  dataUrl: string;
  initialBox: CropBox;
  onUse: (croppedDataUrl: string) => void;
  onSkip: () => void;
  busy?: boolean;
}) {
  const frame = useRef<HTMLDivElement>(null);
  const drag = useRef<{ mode: "move" | "resize"; x: number; y: number; box: CropBox } | null>(null);
  const [box, setBox] = useState<CropBox>(initialBox);
  const [working, setWorking] = useState(false);

  function begin(mode: "move" | "resize", event: React.PointerEvent) {
    event.preventDefault();
    event.stopPropagation();
    (event.target as Element).setPointerCapture(event.pointerId);
    drag.current = { mode, x: event.clientX, y: event.clientY, box };
  }

  function move(event: React.PointerEvent) {
    const state = drag.current;
    const rect = frame.current?.getBoundingClientRect();
    if (!state || !rect || rect.width === 0 || rect.height === 0) return;

    const dx = (event.clientX - state.x) / rect.width;
    const dy = (event.clientY - state.y) / rect.height;

    if (state.mode === "move") {
      setBox({
        ...state.box,
        // Clamping to the image is what keeps a dragged box from sliding off
        // the edge and cropping to nothing.
        x: Math.min(Math.max(state.box.x + dx, 0), 1 - state.box.width),
        y: Math.min(Math.max(state.box.y + dy, 0), 1 - state.box.height),
      });
      return;
    }

    setBox({
      ...state.box,
      width: Math.min(Math.max(state.box.width + dx, MIN_SIZE), 1 - state.box.x),
      height: Math.min(Math.max(state.box.height + dy, MIN_SIZE), 1 - state.box.y),
    });
  }

  function end(event: React.PointerEvent) {
    if (drag.current) {
      (event.target as Element).releasePointerCapture?.(event.pointerId);
      drag.current = null;
    }
  }

  async function use() {
    setWorking(true);
    try {
      const image = await loadImage(dataUrl);
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(box.width * image.naturalWidth));
      canvas.height = Math.max(1, Math.round(box.height * image.naturalHeight));

      const context = canvas.getContext("2d");
      if (!context) throw new Error("no canvas");

      context.drawImage(
        image,
        box.x * image.naturalWidth,
        box.y * image.naturalHeight,
        box.width * image.naturalWidth,
        box.height * image.naturalHeight,
        0,
        0,
        canvas.width,
        canvas.height,
      );

      onUse(canvas.toDataURL("image/jpeg", 0.85));
    } catch {
      // Cropping is a nicety. If the browser won't do it, keep the page photo.
      onSkip();
    }
  }

  const percent = (value: number) => `${(value * 100).toFixed(3)}%`;
  const disabled = busy || working;

  return (
    <div>
      <p className="eyebrow">The picture for this recipe</p>
      <p className="mt-2 mb-4 text-[0.9375rem] leading-relaxed text-muted">
        Drag the box over the dish, or pull its corner to resize. This is what you'll see in the
        book — the whole page stays saved either way.
      </p>

      <div
        ref={frame}
        className="relative touch-none select-none bg-tint"
        onPointerMove={move}
        onPointerUp={end}
        onPointerCancel={end}
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={dataUrl} alt="The page you photographed" className="block w-full" />

        {/* Everything outside the box goes quiet, so the crop reads at a glance. */}
        <div className="pointer-events-none absolute inset-0 bg-ink/45" />
        <div
          className="absolute overflow-hidden"
          style={{
            left: percent(box.x),
            top: percent(box.y),
            width: percent(box.width),
            height: percent(box.height),
          }}
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={dataUrl}
            alt=""
            aria-hidden
            className="absolute max-w-none"
            style={{
              width: percent(1 / box.width),
              height: percent(1 / box.height),
              left: percent(-box.x / box.width),
              top: percent(-box.y / box.height),
            }}
          />
        </div>

        <div
          role="presentation"
          onPointerDown={(event) => begin("move", event)}
          className="absolute cursor-move border-2 border-paper shadow-[0_0_0_1px_rgba(0,0,0,0.35)]"
          style={{
            left: percent(box.x),
            top: percent(box.y),
            width: percent(box.width),
            height: percent(box.height),
          }}
        >
          <div
            role="presentation"
            onPointerDown={(event) => begin("resize", event)}
            className="absolute -right-3 -bottom-3 h-7 w-7 cursor-se-resize rounded-full
              border-2 border-paper bg-ink"
          />
        </div>
      </div>

      <div className="mt-5 flex flex-col gap-3">
        <button type="button" onClick={use} disabled={disabled} className="btn-ink">
          {disabled ? "Working…" : "Use this crop"}
        </button>
        <button type="button" onClick={onSkip} disabled={disabled} className="btn-outline">
          Use the whole page instead
        </button>
      </div>
    </div>
  );
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error("Couldn't load that image."));
    image.src = src;
  });
}
