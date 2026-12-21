import { FilesStudio } from "@/components/files-studio";

export const metadata = { title: "Image files", description: "Upload images and download them back, one by one or as a zip." };

export default function FilesPage() {
  return <FilesStudio />;
}
