/**
 * Browser-side image prep. Phone cameras produce 3-8 MB JPEGs; we only need
 * enough resolution to read a printed recipe, so downscale before anything
 * touches the network. Keeps uploads fast on mobile data and the database
 * small.
 *
 * A page of a cookbook is denser than a wine label — small ingredient type,
 * two columns, sometimes a whole spread — so this keeps more resolution than
 * you would need for a photograph of a dish.
 */

const MAX_EDGE = 2000;
const QUALITY = 0.85;

export type PreparedImage = {
  dataUrl: string;
  width: number;
  height: number;
};

export async function fileToCompressedDataUrl(file: File): Promise<PreparedImage> {
  const bitmap = await loadBitmap(file);

  const scale = Math.min(1, MAX_EDGE / Math.max(bitmap.width, bitmap.height));
  const width = Math.round(bitmap.width * scale);
  const height = Math.round(bitmap.height * scale);

  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;

  const context = canvas.getContext("2d");
  if (!context) throw new Error("Your browser wouldn't let us process that photo.");

  context.drawImage(bitmap, 0, 0, width, height);
  if ("close" in bitmap) bitmap.close();

  return { dataUrl: canvas.toDataURL("image/jpeg", QUALITY), width, height };
}

/**
 * Turns a picture a quarter-turn clockwise, in the browser, before it's ever
 * uploaded. Phones get landscape shots wrong often enough — and cookbooks are
 * photographed at enough odd angles — that being able to straighten one on the
 * spot matters more than saving a re-encode.
 */
export async function rotateDataUrl(image: PreparedImage): Promise<PreparedImage> {
  const source = await loadImageElement(image.dataUrl);

  const canvas = document.createElement("canvas");
  // Width and height swap on a quarter turn.
  canvas.width = image.height;
  canvas.height = image.width;

  const context = canvas.getContext("2d");
  if (!context) throw new Error("Your browser wouldn't let us turn that photo.");

  // Move the origin to the new centre, turn, then draw the image centred on it.
  context.translate(canvas.width / 2, canvas.height / 2);
  context.rotate(Math.PI / 2);
  context.drawImage(source, -image.width / 2, -image.height / 2, image.width, image.height);

  return {
    dataUrl: canvas.toDataURL("image/jpeg", QUALITY),
    width: canvas.width,
    height: canvas.height,
  };
}

function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const element = new Image();
    element.onload = () => resolve(element);
    element.onerror = () => reject(new Error("Couldn't read that image."));
    element.src = src;
  });
}

async function loadBitmap(file: File): Promise<ImageBitmap | HTMLImageElement> {
  // createImageBitmap honours EXIF orientation, which matters for photos taken
  // in portrait; the <img> fallback is for browsers without it.
  if (typeof createImageBitmap === "function") {
    try {
      return await createImageBitmap(file, { imageOrientation: "from-image" });
    } catch {
      // Fall through to the <img> path.
    }
  }

  const url = URL.createObjectURL(file);
  try {
    return await new Promise<HTMLImageElement>((resolve, reject) => {
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = () => reject(new Error("Couldn't read that image."));
      image.src = url;
    });
  } finally {
    // Revoking after decode is safe — the bitmap data is already in memory.
    setTimeout(() => URL.revokeObjectURL(url), 0);
  }
}
