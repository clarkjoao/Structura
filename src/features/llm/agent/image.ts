/** An image as base64, with its media type. */
export interface Base64Image {
  mediaType: string;
  data: string;
}

/** The size that fits `max` on its longer side, keeping the proportions; never larger. */
export function fitWithin(
  width: number,
  height: number,
  max: number,
): { width: number; height: number } {
  const scale = Math.min(1, max / Math.max(width, height));
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  };
}

/**
 * Redraws an image smaller, on white, as JPEG: for the model, which may read a transparent PNG's
 * clear pixels as black (the diagram's own export is transparent), and for a thread, which must
 * not keep a multi-megabyte capture. Needs a browser's canvas; returns null anywhere else, and the
 * caller keeps the original.
 */
export async function rasterize(
  image: Base64Image,
  options: { max: number; quality: number },
): Promise<Base64Image | null> {
  try {
    if (typeof document === "undefined" || typeof Image === "undefined") return null;
    const source = new Image();
    source.src = `data:${image.mediaType};base64,${image.data}`;
    await source.decode();
    const { width, height } = fitWithin(source.naturalWidth, source.naturalHeight, options.max);
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext("2d");
    if (!context) return null;
    context.fillStyle = "#ffffff";
    context.fillRect(0, 0, width, height);
    context.drawImage(source, 0, 0, width, height);
    const url = canvas.toDataURL("image/jpeg", options.quality);
    return { mediaType: "image/jpeg", data: url.slice(url.indexOf(",") + 1) };
  } catch {
    return null;
  }
}

/** The long side a model is sent: past it the API resizes anyway. */
export const MODEL_IMAGE_MAX = 1568;
/** The long side a thread keeps. */
export const THUMBNAIL_MAX = 640;
