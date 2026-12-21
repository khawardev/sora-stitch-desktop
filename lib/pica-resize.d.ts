// pica's synchronous resize core (no workers or canvas), used for the photo Lanczos resize.
declare module "pica/lib/mm_resize/resize.js" {
  export default function resize(options: { src: ArrayLike<number>; width: number; height: number; toWidth: number; toHeight: number; scaleX?: number; scaleY?: number; offsetX?: number; offsetY?: number; filter?: "box" | "hamming" | "lanczos2" | "lanczos3" | "mks2013" }): Uint8Array;
}
