import { HugeiconsIcon, type HugeiconsProps, type IconSvgElement } from "@hugeicons/react";
import {
  Analytics01Icon,
  ArrowDown01Icon,
  ArrowLeft01Icon,
  ArrowLeft02Icon,
  ArrowRight01Icon,
  ArrowRight02Icon,
  Bookmark02Icon,
  Calendar03Icon,
  Clock01Icon,
  ArrowTurnBackwardIcon,
  Delete02Icon,
  Copy01Icon,
  CrownIcon,
  FavouriteIcon,
  Home01Icon,
  Image01Icon,
  InstagramIcon,
  Layers01Icon,
  LayoutTemplateIcon,
  MagicWand01Icon,
  MoreHorizontalIcon,
  PaintBoardIcon,
  PauseIcon,
  PlayIcon,
  PlusSignIcon,
  RepeatIcon,
  Search01Icon,
  Settings01Icon,
  Share08Icon,
  SparklesIcon,
  TextFontIcon,
  TextIcon,
  TiktokIcon,
  UnfoldMoreIcon,
  Video01Icon,
  ViewIcon,
  ViewOffSlashIcon,
  ZapIcon,
  Cancel01Icon,
  Notification03Icon,
  Logout03Icon,
  UserCircleIcon,
  LockKeyIcon,
  Link01Icon,
  ReloadIcon,
  Tick02Icon,
  Alert02Icon,
  Mail01Icon,
  SmartPhone01Icon,
  ComputerIcon,
  CreditCardIcon,
  Invoice01Icon,
  Sun03Icon,
  Moon02Icon,
  PinterestIcon,
  ChatGptIcon,
  ClaudeIcon,
  TumblrIcon,
  UserAdd01Icon,
  Unlink04Icon,
  InformationCircleIcon,
  Rocket01Icon,
  Shield01Icon,
  ArrowUpRight01Icon,
  Globe02Icon,
  Camera01Icon,
  TextAlignLeftIcon,
  TextAlignCenterIcon,
  TextAlignRightIcon,
  TextAlignJustifyLeftIcon,
  AlignTopIcon,
  AlignVerticalCenterIcon,
  AlignBottomIcon,
  HorizontalResizeIcon,
  VerticalResizeIcon,
  ResizeFieldRectangleIcon,
  DragDropVerticalIcon,
  SquareIcon,
  GridIcon,
  Idea01Icon,
  TShirtIcon,
  PackageIcon,
  Album01Icon,
  Pdf01Icon,
  Book02Icon,
  Folder01Icon,
  Coins01Icon,
  CpuIcon,
  Key01Icon,
  SidebarLeftIcon,
  Store01Icon,
  FolderOpenIcon,
  PencilEdit02Icon,
  GridTableIcon,
  Image02Icon,
  AiImage01Icon,
  DicesIcon,
  Download02Icon,
  File02Icon,
  Folder03Icon,
  Grid2x2Icon,
  GroupItemsIcon,
  HangerIcon,
  Home04Icon,
  IdeaIcon,
  ImageCompositionOvalIcon,
  LayoutAlignBottomIcon,
  PackageOpenIcon,
  PaintbrushVerticalIcon,
  QuillWrite01Icon,
  SearchVisualIcon,
  Settings02Icon,
  ShieldIcon,
  ShoppingBag01Icon,
  TextCreationIcon,
  AiGenerativeIcon,
  HandGrabIcon,
  EraserIcon,
  PipetteIcon,
  SquareDashedMousePointerIcon,
  ArrowTurnForwardIcon,
  Maximize01Icon,
  FileScriptIcon,
  SquareUnlock02Icon,
  UnavailableIcon,
  ImageAdd02Icon,
  FlipHorizontalIcon,
  FlipVerticalIcon,
  MinusSignIcon,
  PencilRulerIcon,
  FloppyDiskIcon,
  ArrowUp02Icon,
  ArrowDown02Icon,
  BookOpen01Icon,
  HashtagIcon,
  Cursor01Icon,
  ShuffleIcon,
  AlertCircleIcon,
  CheckmarkCircle02Icon,
  SidebarRightIcon,
  Upload06Icon,
  ArrowShrink02Icon,
  ArrowExpand02Icon,
} from "@hugeicons/core-free-icons";

export type IconProps = Omit<HugeiconsProps, "icon" | "altIcon"> & {
  /** Solid version (for the active nav item). Only icons created with a `solid` map change. */
  filled?: boolean;
  /** Two-tone look (active sidebar row): closed shapes get a soft fill under the stroke. */
  duotone?: boolean;
};
export type Icon = (props: IconProps) => React.ReactNode;

/**
 * Free Hugeicons are stroke-only. A solid look is built from the same paths:
 * `fill` parts get filled, `cut` parts are drawn in --panel (the active pill colour) so they read as cut-outs.
 */
function solidOf(icon: IconSvgElement, { fill, cut = [] }: { fill: number[]; cut?: number[] }): IconSvgElement {
  return icon.map(([tag, attrs], index) => [
    tag,
    fill.includes(index) ? { ...attrs, fill: "currentColor" } : cut.includes(index) ? { ...attrs, stroke: "var(--panel)" } : attrs,
  ]) as IconSvgElement;
}

const closed = (tag: string, attrs: Record<string, unknown>) => tag !== "path" || /z\s*$/i.test(String(attrs.d ?? ""));
function duotoneOf(icon: IconSvgElement): IconSvgElement {
  return icon.map(([tag, attrs]) => [tag, closed(tag, attrs) ? { ...attrs, fill: "currentColor", fillOpacity: 0.2 } : attrs]) as IconSvgElement;
}

function createIcon(icon: IconSvgElement, displayName: string, solid?: { fill: number[]; cut?: number[] }) {
  const solidIcon = solid ? solidOf(icon, solid) : icon;
  const duoIcon = duotoneOf(icon);
  const Icon = ({ size = 24, strokeWidth = 1.5, filled, duotone, ...props }: IconProps) => (
    <HugeiconsIcon icon={filled ? solidIcon : duotone ? duoIcon : icon} size={size} strokeWidth={strokeWidth} {...props} />
  );
  Icon.displayName = displayName;
  return Icon;
}

export const Analytics = createIcon(Analytics01Icon, "Analytics", { fill: [3], cut: [0, 1, 2] });
export const ArrowLeft = createIcon(ArrowLeft02Icon, "ArrowLeft");
export const ArrowRight = createIcon(ArrowRight02Icon, "ArrowRight");
export const Bookmark = createIcon(Bookmark02Icon, "Bookmark");
export const Calendar = createIcon(Calendar03Icon, "Calendar", { fill: [1], cut: [2, 3] });
export const ChevronDown = createIcon(ArrowDown01Icon, "ChevronDown");
export const ChevronLeft = createIcon(ArrowLeft01Icon, "ChevronLeft");
export const ChevronRight = createIcon(ArrowRight01Icon, "ChevronRight");
// Solid disc with the tick cut out (evenodd), so the tick shows whatever sits behind it.
const SolidCheckCircle = [["path", { d: "M22 12c0 5.523-4.477 10-10 10S2 17.523 2 12S6.477 2 12 2s10 4.477 10 10m-5.97-3.03a.75.75 0 0 1 0 1.06l-5 5a.75.75 0 0 1-1.06 0l-2-2a.75.75 0 1 1 1.06-1.06l1.47 1.47l2.235-2.235L14.97 8.97a.75.75 0 0 1 1.06 0", fill: "currentColor", fillRule: "evenodd", clipRule: "evenodd", key: "0" }]] as unknown as IconSvgElement;
// No strokeWidth: HugeiconsIcon would then stroke the path and fill the tick back in.
// eslint-disable-next-line @typescript-eslint/no-unused-vars
export const CircleCheck = ({ size = 24, strokeWidth, filled, ...props }: IconProps) => <HugeiconsIcon icon={SolidCheckCircle} size={size} {...props} />;
CircleCheck.displayName = "CircleCheck";
export const Clock = createIcon(Clock01Icon, "Clock");
export const Copy = createIcon(Copy01Icon, "Copy");
export const Crown = createIcon(CrownIcon, "Crown");
export const Download = createIcon(Download02Icon, "Download");
export const Eye = createIcon(ViewIcon, "Eye");
export const EyeOff = createIcon(ViewOffSlashIcon, "EyeOff");
export const Trash = createIcon(Delete02Icon, "Trash");
export const Undo = createIcon(ArrowTurnBackwardIcon, "Undo");
export const Heart = createIcon(FavouriteIcon, "Heart");
export const Home = createIcon(Home01Icon, "Home", { fill: [0] });
export const Picture = createIcon(Image01Icon, "Picture", { fill: [1], cut: [0, 2] });
export const Instagram = createIcon(InstagramIcon, "Instagram");
export const Layers = createIcon(Layers01Icon, "Layers", { fill: [0] });
export const AlignLeft = createIcon(TextAlignLeftIcon, "AlignLeft");
export const AlignCenter = createIcon(TextAlignCenterIcon, "AlignCenter");
export const AlignRight = createIcon(TextAlignRightIcon, "AlignRight");
export const AlignJustify = createIcon(TextAlignJustifyLeftIcon, "AlignJustify");
export const AlignTop = createIcon(AlignTopIcon, "AlignTop");
export const AlignMiddle = createIcon(AlignVerticalCenterIcon, "AlignMiddle");
export const AlignBottom = createIcon(AlignBottomIcon, "AlignBottom");
export const AutoWidth = createIcon(HorizontalResizeIcon, "AutoWidth");
export const AutoHeight = createIcon(VerticalResizeIcon, "AutoHeight");
export const FixedSize = createIcon(ResizeFieldRectangleIcon, "FixedSize");
export const DragHandle = createIcon(DragDropVerticalIcon, "DragHandle");
export const Shape = createIcon(SquareIcon, "Shape");
export const MagicWand = createIcon(MagicWand01Icon, "MagicWand");
export const More = createIcon(MoreHorizontalIcon, "More");
export const Palette = createIcon(PaintBoardIcon, "Palette");
export const Pause = createIcon(PauseIcon, "Pause");
export const Play = createIcon(PlayIcon, "Play");
export const Plus = createIcon(PlusSignIcon, "Plus");
export const Repeat = createIcon(RepeatIcon, "Repeat");
export const Search = createIcon(Search01Icon, "Search");
export const Settings = createIcon(Settings01Icon, "Settings", { fill: [0], cut: [1] });
export const Share = createIcon(Share08Icon, "Share");
export const Sparkles = createIcon(SparklesIcon, "Sparkles");
export const Template = createIcon(LayoutTemplateIcon, "Template", { fill: [0, 1, 2] });
export const Text = createIcon(TextIcon, "Text");
export const TextFont = createIcon(TextFontIcon, "TextFont");
export const Tiktok = createIcon(TiktokIcon, "Tiktok");
export const UnfoldMore = createIcon(UnfoldMoreIcon, "UnfoldMore");
export const Upload = createIcon(Upload06Icon, "Upload");
export const Video = createIcon(Video01Icon, "Video");
export const Zap = createIcon(ZapIcon, "Zap", { fill: [0] });
export const Close = createIcon(Cancel01Icon, "Close");
export const Bell = createIcon(Notification03Icon, "Bell");
export const Logout = createIcon(Logout03Icon, "Logout");
export const User = createIcon(UserCircleIcon, "User", { fill: [2], cut: [0, 1] });
export const Lock = createIcon(LockKeyIcon, "Lock");
export const LinkIcon = createIcon(Link01Icon, "Link");
export const Refresh = createIcon(ReloadIcon, "Refresh");
/** Bare tick, for spots already drawn inside a round badge. */
export const Tick = createIcon(Tick02Icon, "Tick");
/** The app's one check: white tick on a solid green disc, no ring (a cut-out tick on a white backing showed a white edge). `size` is the disc in px. */
export const PickedBadge = ({ size = 20, className }: { size?: number; className?: string }) => (
  <span className={`flex shrink-0 items-center justify-center rounded-full bg-success text-white ${className ?? ""}`} style={{ width: size, height: size }}>
    <Tick size={Math.round(size * 0.7)} strokeWidth={2.5} />
  </span>
);
export const Check = PickedBadge;
export const Alert = createIcon(Alert02Icon, "Alert");
export const Mail = createIcon(Mail01Icon, "Mail");
export const Phone = createIcon(SmartPhone01Icon, "Phone");
export const Monitor = createIcon(ComputerIcon, "Monitor");
export const Card = createIcon(CreditCardIcon, "Card", { fill: [0], cut: [1, 2, 3] });
export const Receipt = createIcon(Invoice01Icon, "Receipt");
export const Sun = createIcon(Sun03Icon, "Sun");
export const Moon = createIcon(Moon02Icon, "Moon");
export const Pinterest = createIcon(PinterestIcon, "Pinterest");
export const ChatGpt = createIcon(ChatGptIcon, "ChatGpt");
export const Claude = createIcon(ClaudeIcon, "Claude");
export const Tumblr = createIcon(TumblrIcon, "Tumblr");
/** coolicons note-edit duocolor round (CC BY 4.0, github.com/krystonschwarze/coolicons): pen at 40% over the note outline. */
export const Edit = ({ size = 24, className }: Pick<IconProps, "size" | "className">) => (
  <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden className={className}>
    <g fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="2">
      <path strokeOpacity=".4" d="M9 15v-3l9-9l3 3l-9 9Zm6-9l3 3" />
      <path d="M11 4H8a4 4 0 0 0-4 4v8a4 4 0 0 0 4 4h8a4 4 0 0 0 4-4v-3" />
    </g>
  </svg>
);
export const UserAdd = createIcon(UserAdd01Icon, "UserAdd", { fill: [2] });
export const Unlink = createIcon(Unlink04Icon, "Unlink");
export const Info = createIcon(InformationCircleIcon, "Info");
export const Rocket = createIcon(Rocket01Icon, "Rocket");
export const Shield = createIcon(Shield01Icon, "Shield");
/** Remix Icon quill-pen-ai-fill (Apache 2.0, github.com/Remix-Design/RemixIcon). */
export const AiMagic = ({ size = 24, className }: Pick<IconProps, "size" | "className">) => (
  <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden className={className}>
    <path
      fill="currentColor"
      d="m4.713 7.128l-.246.566a.506.506 0 0 1-.934 0l-.246-.566a4.36 4.36 0 0 0-2.22-2.25l-.759-.339a.53.53 0 0 1 0-.963l.717-.319A4.37 4.37 0 0 0 3.276.931L3.53.32a.506.506 0 0 1 .942 0l.253.61a4.37 4.37 0 0 0 2.25 2.327l.718.32a.53.53 0 0 1 0 .962l-.76.338a4.36 4.36 0 0 0-2.219 2.251m-1.65 14.485C4.09 15.422 6.312 1.997 21 1.997c-1.496 3-2.5 4.5-3.5 5.5l-1 1l1.5 1c-1 3-4 6.5-8 7q-4.003.5-5.002 5.5H3z"
    />
  </svg>
);
// Eight still bars; a highlight runs round them (Instagram-style), the icon itself never rotates.
export const Spinner = ({ size = 24, className }: IconProps) => (
  // animation:none: callers pass animate-spin/loading-icon; the bars already fade, so the svg must not rotate too.
  <svg width={size} height={size} viewBox="0 0 24 24" className={className} style={{ animation: "none" }} aria-hidden>
    {Array.from({ length: 8 }, (_, i) => (
      <rect
        key={i}
        x={10.25}
        y={1}
        width={3.5}
        height={6}
        rx={1.75}
        fill="currentColor"
        transform={`rotate(${i * 45} 12 12)`}
        opacity={0.25}
      >
        {/* SVG's own animation: needs no global CSS keyframes. */}
        <animate attributeName="opacity" values="1;0.25" dur="0.8s" begin={`${(i - 8) * 0.1}s`} repeatCount="indefinite" />
      </rect>
    ))}
  </svg>
);
Spinner.displayName = "Spinner";
export const External = createIcon(ArrowUpRight01Icon, "External");
export const Globe = createIcon(Globe02Icon, "Globe");
export const Camera = createIcon(Camera01Icon, "Camera");
/** Reicon send-filled (MIT, github.com/dqev/reicon). */
export const Send = ({ size = 24, className }: Pick<IconProps, "size" | "className">) => (
  <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden className={className}>
    <path fill="currentColor" d="M18.38 1.44c2.606-.918 5.084 1.605 4.182 4.201l-5.178 14.9c-1.01 2.904-5.076 2.959-6.162.083l-1.924-4.86l4.732-4.734a.75.75 0 1 0-1.06-1.06l-4.74 4.739l-4.89-1.818l-.016-.006C.5 11.762.578 7.716 3.444 6.705z" />
  </svg>
);

// SoraStitch tool and app icons, picked from Hugeicons for what each page does.
export const PatternGrid = createIcon(GridIcon, "PatternGrid");
export const Idea = createIcon(Idea01Icon, "Idea");
export const Shirt = createIcon(TShirtIcon, "Shirt");
export const Package = createIcon(PackageIcon, "Package");
export const Images = createIcon(Album01Icon, "Images");
export const PdfFile = createIcon(Pdf01Icon, "PdfFile");
export const Book = createIcon(Book02Icon, "Book");
export const Folder = createIcon(Folder01Icon, "Folder");
export const Coins = createIcon(Coins01Icon, "Coins");
export const Cpu = createIcon(CpuIcon, "Cpu");
export const Key = createIcon(Key01Icon, "Key");
export const SidebarToggle = createIcon(SidebarLeftIcon, "SidebarToggle");
export const Store = createIcon(Store01Icon, "Store");
export const FolderOpen = createIcon(FolderOpenIcon, "FolderOpen");
export const Pencil = createIcon(PencilEdit02Icon, "Pencil");
export const GridTable = createIcon(GridTableIcon, "GridTable");
export const Gallery = createIcon(Image02Icon, "Gallery");

// Sidebar icons (picked in the icon picker, 2026-12-21).
export const NavHome = createIcon(Home04Icon, "NavHome");
export const NavPatterns = createIcon(Folder03Icon, "NavPatterns");
export const NavSettings = createIcon(Settings02Icon, "NavSettings");
export const NavEditor = createIcon(Grid2x2Icon, "NavEditor");
export const NavText = createIcon(TextCreationIcon, "NavText");
export const NavIdeas = createIcon(IdeaIcon, "NavIdeas");
export const NavListing = createIcon(Image02Icon, "NavListing");
export const NavEmbroidery = createIcon(HangerIcon, "NavEmbroidery");
export const NavSets = createIcon(GroupItemsIcon, "NavSets");
export const NavBundles = createIcon(PackageOpenIcon, "NavBundles");
export const NavBatch = createIcon(ImageCompositionOvalIcon, "NavBatch");
export const NavPdf = createIcon(File02Icon, "NavPdf");
export const NavFilet = createIcon(GridIcon, "NavFilet");
export const NavTapestry = createIcon(PaintbrushVerticalIcon, "NavTapestry");
export const NavFiles = createIcon(Download02Icon, "NavFiles");
export const NavWatermark = createIcon(ShieldIcon, "NavWatermark");
export const NavBook = createIcon(Book02Icon, "NavBook");
export const NavShop = createIcon(ShoppingBag01Icon, "NavShop");
export const NavSurprise = createIcon(DicesIcon, "NavSurprise");
export const NavOwnIdea = createIcon(QuillWrite01Icon, "NavOwnIdea");
export const NavInspiration = createIcon(SearchVisualIcon, "NavInspiration");
export const NavAiPhotos = createIcon(AiImage01Icon, "NavAiPhotos");
export const NavMockups = createIcon(LayoutAlignBottomIcon, "NavMockups");
export const NavDownload = createIcon(Download02Icon, "NavDownload");
export const NavModel = createIcon(AiGenerativeIcon, "NavModel");

// Canvas tools and page actions (were lucide; same Hugeicons set as the sidebar).
export const Hand = createIcon(HandGrabIcon, "Hand");
export const Eraser = createIcon(EraserIcon, "Eraser");
export const Pipette = createIcon(PipetteIcon, "Pipette");
export const SelectArea = createIcon(SquareDashedMousePointerIcon, "SelectArea");
export const Redo = createIcon(ArrowTurnForwardIcon, "Redo");
export const Maximize = createIcon(ArrowExpand02Icon, "Maximize");
export const Minimize = createIcon(ArrowShrink02Icon, "Minimize");
export const FitView = createIcon(Maximize01Icon, "FitView");
export const FileCode = createIcon(FileScriptIcon, "FileCode");
export const LockOpen = createIcon(SquareUnlock02Icon, "LockOpen");
export const Ban = createIcon(UnavailableIcon, "Ban");
export const ImageAdd = createIcon(ImageAdd02Icon, "ImageAdd");
export const FlipH = createIcon(FlipHorizontalIcon, "FlipH");
export const FlipV = createIcon(FlipVerticalIcon, "FlipV");
export const Minus = createIcon(MinusSignIcon, "Minus");
export const PencilRuler = createIcon(PencilRulerIcon, "PencilRuler");
export const Save = createIcon(FloppyDiskIcon, "Save");
export const ArrowUp = createIcon(ArrowUp02Icon, "ArrowUp");
export const ArrowDown = createIcon(ArrowDown02Icon, "ArrowDown");
export const BookOpen = createIcon(BookOpen01Icon, "BookOpen");
export const Hash = createIcon(HashtagIcon, "Hash");
export const Cursor = createIcon(Cursor01Icon, "Cursor");
export const Shuffle = createIcon(ShuffleIcon, "Shuffle");
export const CircleAlert = createIcon(AlertCircleIcon, "CircleAlert");
export const CircleTick = createIcon(CheckmarkCircle02Icon, "CircleTick");
export const PanelLeft = createIcon(SidebarLeftIcon, "PanelLeft");
export const PanelRight = createIcon(SidebarRightIcon, "PanelRight");
