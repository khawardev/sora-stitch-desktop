/** PDF pages shown in the video: pages 1-4 and the final page, in document order, without repeats. */
export function videoPages(total: number): number[] {
  if (!Number.isInteger(total) || total < 1) throw new Error("The PDF has no pages.");
  return [...new Set([1, 2, 3, 4, total].filter(page => page <= total))];
}
/** The square video lasts 6 seconds, however many pages it scrolls through. */
export const VIDEO_DURATION_MS = 6000;
/** A bundle's video first holds on all its designs for 2 seconds more. */
export const bundleHoldMs = (designs: number) => designs > 1 ? 2000 : 0;
