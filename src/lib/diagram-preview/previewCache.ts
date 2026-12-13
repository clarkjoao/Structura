import { compressToUTF16, decompressFromUTF16 } from "lz-string";
import { kvGetItem, kvKeys, kvRemoveItem, kvSetItem } from "@/infrastructure/persistence/kvStorage";
import type { PreviewTheme } from "./generatePreviewSvg";

const PREVIEW_KEY_PREFIX = "structura_diagram-preview:";
const DARK_SEGMENT = "dark:";

/**
 * Stored previews are compressed (raw SVG is highly repetitive, ~5x smaller) and tagged
 * with this marker. Values without it are legacy raw SVG and are still read as-is.
 */
const COMPRESSED_MARKER = "lz:";

/** Light keeps the original key so previews cached before themes existed stay valid. */
function previewKey(diagramId: string, theme: PreviewTheme = "light"): string {
  return theme === "dark"
    ? `${PREVIEW_KEY_PREFIX}${DARK_SEGMENT}${diagramId}`
    : `${PREVIEW_KEY_PREFIX}${diagramId}`;
}

function encode(svg: string): string {
  return COMPRESSED_MARKER + compressToUTF16(svg);
}

function decode(stored: string): string | null {
  if (!stored.startsWith(COMPRESSED_MARKER)) return stored;
  const svg = decompressFromUTF16(stored.slice(COMPRESSED_MARKER.length));
  return svg === "" ? null : svg;
}

export function setPreview(diagramId: string, svg: string, theme: PreviewTheme = "light"): void {
  // A failed write (quota) drops the stale entry rather than leaving an outdated preview.
  if (!kvSetItem(previewKey(diagramId, theme), encode(svg))) {
    kvRemoveItem(previewKey(diagramId, theme));
  }
}

export function getPreview(diagramId: string, theme: PreviewTheme = "light"): string | null {
  try {
    const stored = kvGetItem(previewKey(diagramId, theme));
    return stored === null ? null : decode(stored);
  } catch {
    return null;
  }
}

export function deletePreview(diagramId: string): void {
  try {
    kvRemoveItem(previewKey(diagramId, "light"));
    kvRemoveItem(previewKey(diagramId, "dark"));
  } catch {
    // ignore
  }
}

export function clearAllPreviews(): void {
  if (typeof window === "undefined") return;

  for (const key of kvKeys()) {
    if (key.startsWith(PREVIEW_KEY_PREFIX)) kvRemoveItem(key);
  }
}

function diagramIdOfKey(key: string): string {
  const rest = key.slice(PREVIEW_KEY_PREFIX.length);
  return rest.startsWith(DARK_SEGMENT) ? rest.slice(DARK_SEGMENT.length) : rest;
}

/**
 * Removes previews whose diagram no longer exists (deleted elsewhere, imported over, cleared
 * workspace). Without this they accumulate until the shared ~5 MB quota is exhausted.
 */
export function pruneOrphanPreviews(liveDiagramIds: ReadonlySet<string>): number {
  let removed = 0;
  for (const key of kvKeys()) {
    if (!key.startsWith(PREVIEW_KEY_PREFIX)) continue;
    if (liveDiagramIds.has(diagramIdOfKey(key))) continue;
    kvRemoveItem(key);
    removed += 1;
  }
  return removed;
}
