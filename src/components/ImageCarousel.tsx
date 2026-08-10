"use client";

import { useCallback, useRef, useState } from "react";

/**
 * The main image and the rest, swiped through. Built on native scroll-snap
 * rather than a carousel library: it gets momentum, rubber-banding and
 * trackpad gestures for free, and it still works if the JavaScript is slow to
 * arrive — the pictures are just a row you can scroll.
 */
export default function ImageCarousel({
  photoIds,
  title,
}: {
  photoIds: string[];
  title: string;
}) {
  const scroller = useRef<HTMLDivElement>(null);
  const [index, setIndex] = useState(0);

  const onScroll = useCallback(() => {
    const element = scroller.current;
    if (!element) return;
    const width = element.clientWidth;
    if (width === 0) return;
    setIndex(Math.round(element.scrollLeft / width));
  }, []);

  function goTo(target: number) {
    const element = scroller.current;
    if (!element) return;
    element.scrollTo({ left: target * element.clientWidth, behavior: "smooth" });
  }

  if (photoIds.length === 0) return null;

  return (
    <div>
      <div
        ref={scroller}
        onScroll={onScroll}
        className="flex snap-x snap-mandatory overflow-x-auto overscroll-x-contain
          [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        {photoIds.map((photoId, position) => (
          <div key={photoId} className="w-full shrink-0 snap-center">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={`/api/photos/${photoId}?w=960`}
              alt={
                position === 0
                  ? title
                  : `${title} — picture ${position + 1} of ${photoIds.length}`
              }
              /* The first picture is the largest thing on the page; the rest
                 are only fetched once you swipe toward them. */
              loading={position === 0 ? "eager" : "lazy"}
              className="aspect-[4/3] w-full bg-tint object-cover"
            />
          </div>
        ))}
      </div>

      {photoIds.length > 1 && (
        <div className="mt-3 flex justify-center gap-2">
          {photoIds.map((photoId, position) => (
            <button
              key={photoId}
              type="button"
              onClick={() => goTo(position)}
              aria-label={`Show picture ${position + 1}`}
              aria-current={position === index}
              className={`h-1.5 w-1.5 rounded-full transition-colors ${
                position === index ? "bg-ink" : "bg-rule"
              }`}
            />
          ))}
        </div>
      )}
    </div>
  );
}
