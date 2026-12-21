import { WatermarkRemoverStudio } from "@/components/WatermarkRemoverStudio";

export const metadata = {
  title: "Image watermark remover",
  description: "Inspect and strip C2PA credentials, EXIF, XMP, AI tags, and optional pixel signals from images.",
};

export default function WatermarkRemoverPage() {
  return <WatermarkRemoverStudio />;
}
