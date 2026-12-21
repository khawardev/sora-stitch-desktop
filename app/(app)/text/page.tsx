import { TextStudio } from "@/components/text-studio";

export const metadata = { title: "Cross stitch text generator", description: "Type a name or a date, pick a font, size, colours and a border, and download the cross-stitch chart." };

export default function TextPage() {
  return <TextStudio />;
}
