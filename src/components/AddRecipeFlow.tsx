"use client";

import Link from "next/link";
import { useRef, useState } from "react";
import CropAdjuster from "@/components/CropAdjuster";
import RecipeForm from "@/components/RecipeForm";
import { fileToCompressedDataUrl, type PreparedImage } from "@/lib/image";
import type {
  CropBox,
  PhotoReading,
  RecipeReading,
  SourceType,
  UrlBlocked,
  UrlReading,
} from "@/lib/types";

type Stage = "choose" | "pages" | "link" | "paste" | "reading" | "crop" | "form";

const SOCIAL_HINT =
  /instagram\.com|tiktok\.com|facebook\.com|threads\.(net|com)|(^|\.)x\.com|twitter\.com|pinterest\.|reddit\.com|youtube\.com|youtu\.be/i;

/** What the source picker should start on, judged from the link you pasted. */
function sourceTypeFor(url: string): SourceType {
  if (!url) return "manual";
  return SOCIAL_HINT.test(url) ? "social" : "url";
}

async function uploadPhoto(dataUrl: string): Promise<string | null> {
  try {
    const response = await fetch("/api/photos", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ dataUrl }),
    });
    if (!response.ok) return null;
    const payload = (await response.json()) as { id: string };
    return payload.id;
  } catch {
    return null;
  }
}

export default function AddRecipeFlow() {
  const pageInput = useRef<HTMLInputElement>(null);
  const shotInput = useRef<HTMLInputElement>(null);

  const [stage, setStage] = useState<Stage>("choose");
  const [notice, setNotice] = useState<string | null>(null);
  const [busyLabel, setBusyLabel] = useState("Reading…");

  const [pages, setPages] = useState<PreparedImage[]>([]);
  const [reading, setReading] = useState<RecipeReading | null>(null);
  const [photoIds, setPhotoIds] = useState<string[]>([]);
  const [sourceType, setSourceType] = useState<SourceType>("manual");
  const [sourceUrl, setSourceUrl] = useState("");

  const [crop, setCrop] = useState<{ image: PreparedImage; box: CropBox } | null>(null);
  const [linkValue, setLinkValue] = useState("");
  const [pasteValue, setPasteValue] = useState("");
  const [shots, setShots] = useState<PreparedImage[]>([]);

  /* ---------------------------------------------------------------- */
  /* Photographed pages                                                */
  /* ---------------------------------------------------------------- */

  async function onPagesChosen(event: React.ChangeEvent<HTMLInputElement>) {
    const files = Array.from(event.target.files ?? []);
    event.target.value = ""; // let the same file be re-picked after a retake
    if (files.length === 0) return;

    setNotice(null);
    try {
      const prepared = await Promise.all(files.slice(0, 4).map(fileToCompressedDataUrl));
      setPages((current) => [...current, ...prepared].slice(0, 4));
      setStage("pages");
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Couldn't read that photo.");
    }
  }

  async function readPages() {
    if (pages.length === 0) return;
    setBusyLabel(pages.length > 1 ? "Reading the pages…" : "Reading the page…");
    setStage("reading");
    setNotice(null);

    let result: PhotoReading | null = null;
    try {
      const response = await fetch("/api/extract/photo", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          images: pages.map((page) => ({
            dataUrl: page.dataUrl,
            width: page.width,
            height: page.height,
          })),
        }),
      });

      if (!response.ok) {
        const payload = (await response.json().catch(() => ({}))) as { error?: string };
        setNotice(payload.error ?? "Couldn't read those pages. Fill it in by hand.");
      } else {
        result = (await response.json()) as PhotoReading;
        if (!result.is_recipe) {
          setNotice(result.note ?? "That didn't look like a recipe. Fill it in by hand.");
          result = null;
        } else if (result.confidence === "low") {
          setNotice("The print was hard to read — worth checking this against the page.");
        }
      }
    } catch {
      setNotice("Couldn't reach the reader. Fill it in by hand.");
    }

    setReading(result);
    setSourceType("book");

    const index = result?.dish_photo_index;
    const box = result?.dish_photo_box;
    if (result && box && index !== null && index !== undefined && pages[index]) {
      setCrop({ image: pages[index], box });
      setStage("crop");
      return;
    }

    await storePagesAndContinue(null);
  }

  /**
   * Uploads the cropped dish (if there is one) and then the pages themselves.
   * The pages are kept deliberately: the crop is what you see in the book, but
   * the photograph of the page is the source, and you'll want it when the
   * transcription turns out to have dropped a line.
   */
  async function storePagesAndContinue(croppedDataUrl: string | null) {
    setBusyLabel("Saving the pictures…");
    setStage("reading");

    const ids: string[] = [];
    if (croppedDataUrl) {
      const id = await uploadPhoto(croppedDataUrl);
      if (id) ids.push(id);
    }

    const pageIds = await Promise.all(pages.map((page) => uploadPhoto(page.dataUrl)));
    for (const id of pageIds) if (id) ids.push(id);

    if (ids.length === 0 && pages.length > 0) {
      setNotice((current) =>
        current ?? "The pictures didn't upload, but the recipe below is yours to save.",
      );
    }

    setPhotoIds(ids);
    setCrop(null);
    setStage("form");
  }

  /* ---------------------------------------------------------------- */
  /* A link                                                            */
  /* ---------------------------------------------------------------- */

  async function readLink(event: React.FormEvent) {
    event.preventDefault();
    const url = linkValue.trim();
    if (!url) return;

    setSourceUrl(url);
    setSourceType(sourceTypeFor(url));
    setBusyLabel("Fetching the page…");
    setStage("reading");
    setNotice(null);

    try {
      const response = await fetch("/api/extract/url", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url }),
      });

      const payload = (await response.json().catch(() => ({}))) as
        | UrlReading
        | UrlBlocked
        | { error?: string };

      if (!response.ok) {
        setNotice(
          ("error" in payload && payload.error) || "Couldn't read that link. Fill it in by hand.",
        );
        setStage("form");
        return;
      }

      // The page wouldn't give itself up — almost always a social post. Say so
      // plainly and move to the path that does work, rather than leaving the
      // person to guess why nothing was filled in.
      if ("blocked" in payload && payload.blocked) {
        setPhotoIds(payload.images.map((image) => image.photo_id ?? "").filter(Boolean));
        setNotice(
          payload.suggest_paste
            ? `${payload.reason} Paste the caption or add a screenshot and it'll be read from that.`
            : payload.reason,
        );
        if (payload.source_title) {
          setReading((current) => current ?? emptyReading(payload.source_title));
        }
        setStage(payload.suggest_paste ? "paste" : "form");
        return;
      }

      const result = payload as UrlReading;
      if (!result.is_recipe) {
        setNotice(result.note ?? "There wasn't a recipe on that page.");
        setStage("paste");
        return;
      }

      setReading(result);
      setPhotoIds(result.images.map((image) => image.photo_id ?? "").filter(Boolean));
      setStage("form");
    } catch {
      setNotice("Couldn't reach the reader. Fill it in by hand.");
      setStage("form");
    }
  }

  /* ---------------------------------------------------------------- */
  /* Pasted caption or a screenshot                                    */
  /* ---------------------------------------------------------------- */

  async function onShotsChosen(event: React.ChangeEvent<HTMLInputElement>) {
    const files = Array.from(event.target.files ?? []);
    event.target.value = "";
    if (files.length === 0) return;
    try {
      const prepared = await Promise.all(files.slice(0, 4).map(fileToCompressedDataUrl));
      setShots((current) => [...current, ...prepared].slice(0, 4));
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Couldn't read that screenshot.");
    }
  }

  async function readPaste(event: React.FormEvent) {
    event.preventDefault();
    const text = pasteValue.trim();
    if (text.length < 30 && shots.length === 0) {
      setNotice("Paste the caption, or add a screenshot of the post.");
      return;
    }

    setBusyLabel("Reading it…");
    setStage("reading");
    setNotice(null);

    let result: RecipeReading | null = null;
    try {
      // A caption is the better source when there is one — it's the text the
      // person wrote. A screenshot is what we fall back to.
      const response =
        text.length >= 30
          ? await fetch("/api/extract/text", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ text, context: sourceUrl }),
            })
          : await fetch("/api/extract/photo", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                images: shots.map((shot) => ({
                  dataUrl: shot.dataUrl,
                  width: shot.width,
                  height: shot.height,
                })),
              }),
            });

      if (!response.ok) {
        const payload = (await response.json().catch(() => ({}))) as { error?: string };
        setNotice(payload.error ?? "Couldn't read that. Fill it in by hand.");
      } else {
        result = (await response.json()) as RecipeReading;
        if (!result.is_recipe) {
          setNotice(result.note ?? "Couldn't find a recipe in that. Fill it in by hand.");
          result = null;
        }
      }
    } catch {
      setNotice("Couldn't reach the reader. Fill it in by hand.");
    }

    if (result) setReading(result);

    if (shots.length > 0) {
      setBusyLabel("Saving the pictures…");
      const ids = await Promise.all(shots.map((shot) => uploadPhoto(shot.dataUrl)));
      setPhotoIds((current) => [...current, ...ids.filter((id): id is string => id !== null)]);
    }

    setStage("form");
  }

  /* ---------------------------------------------------------------- */
  /* Render                                                            */
  /* ---------------------------------------------------------------- */

  return (
    <div className="space-y-7">
      <input
        ref={pageInput}
        type="file"
        accept="image/*"
        capture="environment"
        multiple
        className="hidden"
        onChange={onPagesChosen}
      />
      <input
        ref={shotInput}
        type="file"
        accept="image/*"
        multiple
        className="hidden"
        onChange={onShotsChosen}
      />

      {notice && stage !== "reading" && (
        <p className="bg-tint px-4 py-3 text-[0.9375rem] leading-relaxed text-ink-soft">{notice}</p>
      )}

      {stage === "choose" && (
        <div className="border-t border-rule pt-10">
          <p className="essay mx-auto max-w-sm text-center text-[1.5rem] leading-snug text-ink">
            Where's this one from?
          </p>

          <div className="mx-auto mt-8 flex max-w-xs flex-col gap-3">
            <button type="button" className="btn-ink" onClick={() => pageInput.current?.click()}>
              Photograph a book
            </button>
            <button type="button" className="btn-outline" onClick={() => setStage("link")}>
              Paste a link
            </button>
          </div>

          <p className="mt-6 text-center">
            <button type="button" className="link-quiet" onClick={() => setStage("form")}>
              Skip — I'll type it in
            </button>
          </p>
        </div>
      )}

      {stage === "pages" && (
        <div className="border-t border-rule pt-8">
          <p className="eyebrow">
            {pages.length} {pages.length === 1 ? "page" : "pages"}
          </p>
          <p className="mt-2 mb-5 text-[0.9375rem] leading-relaxed text-muted">
            Add the facing page too if the method carries over. The ingredients, method and the
            picture of the dish all get pulled out.
          </p>

          <div className="grid grid-cols-4 gap-3">
            {pages.map((page, index) => (
              <div key={index} className="relative">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={page.dataUrl}
                  alt={`Page ${index + 1}`}
                  className="aspect-[3/4] w-full bg-tint object-cover"
                />
                <button
                  type="button"
                  onClick={() => setPages((current) => current.filter((_, i) => i !== index))}
                  aria-label={`Remove page ${index + 1}`}
                  className="absolute top-1 right-1 flex h-6 w-6 items-center justify-center
                    bg-paper/90 text-[0.875rem] leading-none text-ink-soft"
                >
                  ×
                </button>
              </div>
            ))}
          </div>

          <div className="mt-6 flex flex-col gap-3">
            <button type="button" className="btn-ink" onClick={readPages}>
              Read {pages.length === 1 ? "this page" : "these pages"}
            </button>
            {pages.length < 4 && (
              <button
                type="button"
                className="btn-outline"
                onClick={() => pageInput.current?.click()}
              >
                Add another page
              </button>
            )}
          </div>
        </div>
      )}

      {stage === "link" && (
        <form onSubmit={readLink} className="border-t border-rule pt-8">
          <label htmlFor="link" className="eyebrow block">
            The link
          </label>
          <p className="mt-2 mb-3 text-[0.9375rem] leading-relaxed text-muted">
            A recipe site, or a post. Either way the link is kept, so you can always get back to
            the original.
          </p>
          <input
            id="link"
            type="url"
            inputMode="url"
            autoFocus
            value={linkValue}
            onChange={(event) => setLinkValue(event.target.value)}
            placeholder="https://"
            className="field-boxed"
          />
          <div className="mt-5 flex flex-col gap-3">
            <button type="submit" disabled={!linkValue.trim()} className="btn-ink">
              Read it
            </button>
            <button type="button" className="btn-outline" onClick={() => setStage("choose")}>
              Back
            </button>
          </div>
        </form>
      )}

      {stage === "paste" && (
        <form onSubmit={readPaste} className="border-t border-rule pt-8">
          <label htmlFor="caption" className="eyebrow block">
            Paste the caption
          </label>
          <p className="mt-2 mb-3 text-[0.9375rem] leading-relaxed text-muted">
            Copy the post's text and paste it here — that's usually where the recipe is. A
            screenshot works too if the recipe is in the video or the images.
          </p>
          <textarea
            id="caption"
            value={pasteValue}
            onChange={(event) => setPasteValue(event.target.value)}
            rows={8}
            placeholder="Paste here…"
            className="field-boxed leading-relaxed"
          />

          {shots.length > 0 && (
            <div className="mt-4 grid grid-cols-4 gap-3">
              {shots.map((shot, index) => (
                <div key={index} className="relative">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={shot.dataUrl}
                    alt={`Screenshot ${index + 1}`}
                    className="aspect-square w-full bg-tint object-cover"
                  />
                  <button
                    type="button"
                    onClick={() => setShots((current) => current.filter((_, i) => i !== index))}
                    aria-label={`Remove screenshot ${index + 1}`}
                    className="absolute top-1 right-1 flex h-6 w-6 items-center justify-center
                      bg-paper/90 text-[0.875rem] leading-none text-ink-soft"
                  >
                    ×
                  </button>
                </div>
              ))}
            </div>
          )}

          <div className="mt-5 flex flex-col gap-3">
            <button type="submit" className="btn-ink">
              Read it
            </button>
            <button
              type="button"
              className="btn-outline"
              onClick={() => shotInput.current?.click()}
            >
              {shots.length > 0 ? "Add another screenshot" : "Add a screenshot"}
            </button>
            <button type="button" className="link-quiet" onClick={() => setStage("form")}>
              Skip — I'll type it in
            </button>
          </div>
        </form>
      )}

      {stage === "reading" && (
        <p className="border-t border-rule py-16 text-center eyebrow">{busyLabel}</p>
      )}

      {stage === "crop" && crop && (
        <div className="border-t border-rule pt-8">
          <CropAdjuster
            dataUrl={crop.image.dataUrl}
            initialBox={crop.box}
            onUse={(cropped) => void storePagesAndContinue(cropped)}
            onSkip={() => void storePagesAndContinue(null)}
          />
        </div>
      )}

      {stage === "form" && (
        <RecipeForm
          mode="create"
          reading={reading}
          initialPhotoIds={photoIds}
          initialSourceType={sourceType}
          initialSourceUrl={sourceUrl}
        />
      )}

      {stage !== "form" && stage !== "reading" && (
        <p className="text-center">
          <Link href="/" className="link-quiet">
            Back to the book
          </Link>
        </p>
      )}
    </div>
  );
}

/** A reading that carries only where it came from — used when a page refuses
 *  to be read but still told us its name. */
function emptyReading(sourceTitle: string | null): RecipeReading {
  return {
    is_recipe: false,
    title: null,
    subtitle: null,
    servings: null,
    prep_time: null,
    cook_time: null,
    ingredients: [],
    method: [],
    source_title: sourceTitle,
    source_author: null,
    source_page: null,
    confidence: "low",
    note: null,
  };
}
