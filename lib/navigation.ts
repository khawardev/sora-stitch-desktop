import { NavBatch, NavBook, NavBundles, NavEditor, NavEmbroidery, NavFiles, NavFilet, NavIdeas, NavListing, NavPdf, NavSets, NavTapestry, NavText, NavWatermark, type Icon } from "@/components/ui/icons";

// The product's tools, in one list: the sidebar, the dashboard and the marketing page all read it.
export type ToolId = "editor" | "text" | "ideas" | "templates" | "embroidery" | "bundle-designs" | "bundles" | "bulk-editor" | "pdf-editor" | "kdp" | "mono" | "filet" | "tapestry" | "files" | "watermark-remover";
// Icons: Hugeicons stroke; the active sidebar row draws its icon duotone.
// Sidebar sections: making designs, then turning them into listings.
export type ToolGroup = "Create" | "Sell";
// Sub-pages of a tool: shown under it in the sidebar, opened with ?tab= (lib/use-tab-param.ts). First = default.
export const STUDIO_TABS = [{ value: "single", label: "Single pattern" }, { value: "bundle", label: "Pattern bundle" }, { value: "custom", label: "Custom orders" }] as const;
export const IDEAS_TABS = [{ value: "generate", label: "Surprise me" }, { value: "own", label: "My own idea" }, { value: "inspiration", label: "From inspiration" }] as const;
export const LISTING_TABS = [{ value: "ai", label: "AI photos" }, { value: "mockups", label: "Mockup templates" }] as const;
export const EMBROIDERY_TABS = [{ value: "mockups", label: "Mockups" }, { value: "files", label: "Embroidery files" }] as const;
export const tabValues = <T extends string>(tabs: readonly { value: T }[]) => tabs.map(t => t.value);

export const TOOLS: { id: ToolId; href: string; label: string; description: string; icon: Icon; group: ToolGroup; ai?: boolean; tabs?: readonly { value: string; label: string }[] }[] = [
  { id: "editor", href: "/studio", label: "Cross stitch pattern", description: "Turn artwork into editable cross-stitch charts and printable PDFs, one at a time, as a bundle or for a custom order.", icon: NavEditor, group: "Create", tabs: STUDIO_TABS },
  { id: "tapestry", href: "/tapestry", label: "Tapestry crochet", description: "Turn pictures into tapestry crochet graphs, colour blocks and written instructions.", icon: NavTapestry, group: "Create" },
  { id: "filet", href: "/filet", label: "Filet crochet", description: "Turn pictures into filet crochet charts, written row-by-row instructions and PDFs.", icon: NavFilet, group: "Create" },
  { id: "kdp", href: "/kdp", label: "KDP book", description: "Assemble a print-ready cross-stitch book for Amazon KDP.", icon: NavBook, group: "Create" },
  { id: "mono", href: "/mono", label: "Color by number book", description: "Colour-by-number and one-pen puzzle books for Amazon KDP.", icon: NavBook, group: "Create" },
  { id: "text", href: "/text", label: "Text generator", description: "Type a name or date, pick a font, colours and a border, and get a cross-stitch chart.", icon: NavText, group: "Create" },
  { id: "ideas", href: "/ideas", label: "Ideas & artwork", description: "Find trending design ideas and generate stitch-ready artwork.", icon: NavIdeas, group: "Create", ai: true, tabs: IDEAS_TABS },
  { id: "templates", href: "/templates", label: "Listing photos", description: "Place finished designs into realistic mockup photos.", icon: NavListing, group: "Sell", tabs: LISTING_TABS },
  { id: "embroidery", href: "/embroidery", label: "Embroidery mockups", description: "Preview designs as embroidery on hoops and garments.", icon: NavEmbroidery, group: "Sell", tabs: EMBROIDERY_TABS },
  { id: "bundle-designs", href: "/bundle-designs", label: "Matching sets", description: "Create a coordinated set of designs in one style.", icon: NavSets, group: "Create", ai: true },
  { id: "bundles", href: "/bundles", label: "Bundle listings", description: "Build bundle listing images, names and SEO in one go.", icon: NavBundles, group: "Sell", ai: true },
  { id: "bulk-editor", href: "/bulk-editor", label: "Batch editing", description: "Edit, caption and export many listing images at once.", icon: NavBatch, group: "Sell", ai: true },
  { id: "pdf-editor", href: "/pdf-editor", label: "PDF editor", description: "Adjust pattern PDFs before you sell them.", icon: NavPdf, group: "Create" },
  { id: "files", href: "/files", label: "Image files", description: "Upload images and download them back, one by one or all together.", icon: NavFiles, group: "Sell" },
  { id: "watermark-remover", href: "/watermark-remover", label: "Watermark remover", description: "Strip C2PA, EXIF, XMP and AI provenance metadata from images.", icon: NavWatermark, group: "Sell" },
];
