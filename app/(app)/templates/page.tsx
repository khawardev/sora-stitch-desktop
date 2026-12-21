import { TemplatesStudio } from "@/components/templates-studio";
export const metadata = {title:"Listing photos"};
// ?tab=mockups (linked from the editor and the sidebar) opens Mockup templates (lib/use-tab-param.ts).
export default function TemplatesPage() { return <TemplatesStudio />; }
