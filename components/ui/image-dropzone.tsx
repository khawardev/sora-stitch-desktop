"use client";
import { useState } from "react";
import Image from "next/image";
import { ImageAdd as ImagePlus, Upload } from "@/components/ui/icons";
import { cn } from "@/lib/utils";

export const IMAGE_ACCEPT = "image/png,image/jpeg,image/webp,image/avif,.avif";

// Click or drop an image (or several, with `onFiles`). Shows the chosen image once there is one.
// `accept` and `hint` widen it to other files (the bundle page also takes PDFs).
export function ImageDropzone({ id, image, label, replaceLabel, disabled, onFile, onFiles, className, compact = false, square = false, accept = IMAGE_ACCEPT, hint = "PNG, JPG, WebP or AVIF · up to 15 MB", icon: Icon = ImagePlus }: {
  id: string; image?: string | null; label: string; replaceLabel: string; disabled?: boolean; onFile?: (file: File) => void; onFiles?: (files: File[]) => void; className?: string; compact?: boolean; square?: boolean; accept?: string; hint?: string; icon?: typeof ImagePlus;
}) {
  const take = (list: FileList | null | undefined) => {
    const files = Array.from(list ?? []);
    if (!files.length || disabled) return;
    if (onFiles) onFiles(files); else onFile?.(files[0]);
  };
  const [dragging, setDragging] = useState(false);
  return (
    <label
      htmlFor={id}
      className={cn(
        "flex cursor-pointer flex-col items-center justify-center gap-2 rounded-control border border-dashed border-input bg-background p-4 text-center transition-colors hover:border-primary hover:bg-accent focus-within:ring-2 focus-within:ring-ring",
        compact && "flex-row gap-3 p-3 text-left",
        square && "aspect-square w-full flex-col text-center",
        dragging && "border-primary bg-accent",
        disabled && "pointer-events-none opacity-50",
        className
      )}
      onDragOver={e => { e.preventDefault(); setDragging(true); }}
      onDragLeave={() => setDragging(false)}
      onDrop={e => { e.preventDefault(); setDragging(false); take(e.dataTransfer.files); }}
    >
      {square ? (
        <span className="relative grid min-h-0 w-full flex-1 place-items-center">
          {image ? <Image src={image} alt="" fill sizes="(min-width: 1280px) 264px, (min-width: 1024px) 228px, 100vw" className="object-contain" unoptimized /> : <Icon size={40} className="text-primary" />}
        </span>
      ) : image ? <Image src={image} alt="" width={160} height={160} className={cn("object-contain", compact ? "h-12 w-12 shrink-0" : "h-28 w-28")} unoptimized /> : <Icon size={28} className={cn("shrink-0 text-primary", !compact && "my-4")} />}
      <span className={cn("grid gap-1", !compact && "justify-items-center")}>
        {/* One icon per box: the big picture icon until a file is chosen, then the upload icon beside "Replace". */}
        <span className={cn("inline-flex items-center gap-2 text-base font-medium", !compact && "justify-center")}>{image ? <Upload size={15} /> : null}{image ? replaceLabel : label}</span>
        {hint ? <span className="text-base text-muted-foreground">{hint}</span> : null}
      </span>
      <input id={id} type="file" accept={accept} multiple={Boolean(onFiles)} className="sr-only" disabled={disabled} onChange={e => { take(e.target.files); e.target.value = ""; }} />
    </label>
  );
}
