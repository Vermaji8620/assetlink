/**
 * AssetLink icon set — custom-drawn for this product.
 * Style: 24px grid, 1.75px rounded strokes, with a soft duotone "tone" fill (16% currentColor)
 * on the primary shape. Icons inherit color from text color and size from className (h-4 w-4 …).
 */
import { forwardRef, type ReactNode, type SVGProps } from "react";

export interface IconProps extends SVGProps<SVGSVGElement> {
  size?: number | string;
  strokeWidth?: number | string;
}
export type AppIcon = ReturnType<typeof make>;
/** Kept for compatibility with code that typed icons as LucideIcon. */
export type LucideIcon = AppIcon;

function make(name: string, render: () => ReactNode) {
  const C = forwardRef<SVGSVGElement, IconProps>(function Icon({ size = 24, strokeWidth = 1.75, className, ...rest }, ref) {
    const labelled = !!rest["aria-label"];
    return (
      <svg ref={ref} xmlns="http://www.w3.org/2000/svg" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor"
        strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round" className={`al-icon ${className ?? ""}`}
        aria-hidden={labelled ? undefined : true} role={labelled ? "img" : undefined} focusable="false" {...rest}>
        {render()}
      </svg>
    );
  });
  C.displayName = name;
  return C;
}

// Tone (soft fill) and dot helpers
const T = ({ d }: { d: string }) => <path className="al-tone" d={d} />;
const Dot = ({ x, y, r = 1.15 }: { x: number; y: number; r?: number }) => <circle cx={x} cy={y} r={r} fill="currentColor" stroke="none" />;

/** Programmatic gear outline (custom geometry, rounded teeth). */
function gearPath(cx: number, cy: number, ro: number, ri: number, teeth: number) {
  const pts: string[] = [];
  const step = (Math.PI * 2) / teeth;
  for (let i = 0; i < teeth; i++) {
    const a = i * step - Math.PI / 2;
    const seq = [[ri, a - step * 0.5], [ri, a - step * 0.22], [ro, a - step * 0.14], [ro, a + step * 0.14], [ri, a + step * 0.22]];
    for (const [r, ang] of seq) pts.push(`${(cx + r * Math.cos(ang)).toFixed(2)} ${(cy + r * Math.sin(ang)).toFixed(2)}`);
  }
  return `M${pts.join("L")}Z`;
}
function starPath(cx: number, cy: number, r: number, k = 0.28) {
  const p: string[] = [];
  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI) / 4 - Math.PI / 2;
    const rr = i % 2 === 0 ? r : r * k;
    p.push(`${(cx + rr * Math.cos(a)).toFixed(2)} ${(cy + rr * Math.sin(a)).toFixed(2)}`);
  }
  return `M${p.join("L")}Z`;
}
const GEAR = gearPath(12, 12, 9.3, 7.1, 8);

// ---------------- Primitives ----------------
export const Check = make("Check", () => <path d="M5 12.6l4.2 4.2L19 7.2" />);
export const CheckCheck = make("CheckCheck", () => <><path d="M2.5 12.8l3.8 3.8 8.4-8.9" /><path d="M11.8 16.3l.3.3 9.4-9.4" /></>);
export const X = make("X", () => <path d="M6.5 6.5l11 11M17.5 6.5l-11 11" />);
export const Plus = make("Plus", () => <path d="M12 5v14M5 12h14" />);
export const ChevronDown = make("ChevronDown", () => <path d="M6.5 9.5 12 15l5.5-5.5" />);
export const ChevronLeft = make("ChevronLeft", () => <path d="M14.5 6.5 9 12l5.5 5.5" />);
export const ChevronRight = make("ChevronRight", () => <path d="M9.5 6.5 15 12l-5.5 5.5" />);
export const ChevronsLeft = make("ChevronsLeft", () => <path d="M11.5 6.5 6 12l5.5 5.5M18 6.5 12.5 12l5.5 5.5" />);
export const ChevronsRight = make("ChevronsRight", () => <path d="M12.5 6.5 18 12l-5.5 5.5M6 6.5l5.5 5.5L6 17.5" />);
export const ChevronsUpDown = make("ChevronsUpDown", () => <path d="M8 9.5l4-4 4 4M8 14.5l4 4 4-4" />);
export const ArrowDown = make("ArrowDown", () => <path d="M12 5v14M6.5 13.5 12 19l5.5-5.5" />);
export const ArrowUp = make("ArrowUp", () => <path d="M12 19V5M6.5 10.5 12 5l5.5 5.5" />);
export const ArrowLeft = make("ArrowLeft", () => <path d="M19 12H5M10.5 6.5 5 12l5.5 5.5" />);
export const ArrowRight = make("ArrowRight", () => <path d="M5 12h14M13.5 6.5 19 12l-5.5 5.5" />);
export const MoreHorizontal = make("MoreHorizontal", () => <><Dot x={5.5} y={12} r={1.5} /><Dot x={12} y={12} r={1.5} /><Dot x={18.5} y={12} r={1.5} /></>);
export const Menu = make("Menu", () => <path d="M4 6.5h16M4 12h11M4 17.5h16" />);
export const Loader2 = make("Loader2", () => <><circle cx="12" cy="12" r="8.5" opacity=".2" /><path d="M12 3.5a8.5 8.5 0 0 1 8.5 8.5" /></>);

// ---------------- Status ----------------
const CIRCLE = "M12 3a9 9 0 1 1 0 18 9 9 0 0 1 0-18Z";
export const Info = make("Info", () => <><T d={CIRCLE} /><path d={CIRCLE} /><path d="M12 11v5.5" /><Dot x={12} y={7.9} /></>);
export const CircleAlert = make("CircleAlert", () => <><T d={CIRCLE} /><path d={CIRCLE} /><path d="M12 7.5V13" /><Dot x={12} y={16.3} /></>);
export const CircleHelp = make("CircleHelp", () => <><T d={CIRCLE} /><path d={CIRCLE} /><path d="M9.5 9.6a2.6 2.6 0 0 1 5 .9c0 1.8-2.5 2-2.5 3.6" /><Dot x={12} y={17} /></>);
export const CheckCircle2 = make("CheckCircle2", () => <><T d={CIRCLE} /><path d={CIRCLE} /><path d="M8.3 12.3l2.5 2.5 4.9-5.1" /></>);
export const XCircle = make("XCircle", () => <><T d={CIRCLE} /><path d={CIRCLE} /><path d="M9.2 9.2l5.6 5.6M14.8 9.2l-5.6 5.6" /></>);
const TRI = "M10.3 4.3 2.9 17.4a2 2 0 0 0 1.7 3h14.8a2 2 0 0 0 1.7-3L13.7 4.3a2 2 0 0 0-3.4 0Z";
export const AlertTriangle = make("AlertTriangle", () => <><T d={TRI} /><path d={TRI} /><path d="M12 9.3v4.3" /><Dot x={12} y={16.7} /></>);

// ---------------- Navigation / modules ----------------
export const LayoutDashboard = make("LayoutDashboard", () => <>
  <T d="M5.5 3.5h3a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-3a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2Z" />
  <rect x="3.5" y="3.5" width="7" height="9" rx="2" /><rect x="13.5" y="3.5" width="7" height="5" rx="2" />
  <rect x="13.5" y="11.5" width="7" height="9" rx="2" /><rect x="3.5" y="15.5" width="7" height="5" rx="2" /></>);
export const LayoutGrid = make("LayoutGrid", () => <>
  <T d="M15.5 13.5h3a2 2 0 0 1 2 2v3a2 2 0 0 1-2 2h-3a2 2 0 0 1-2-2v-3a2 2 0 0 1 2-2Z" />
  <rect x="3.5" y="3.5" width="7" height="7" rx="2" /><rect x="13.5" y="3.5" width="7" height="7" rx="2" /><rect x="3.5" y="13.5" width="7" height="7" rx="2" /><rect x="13.5" y="13.5" width="7" height="7" rx="2" /></>);
export const Building2 = make("Building2", () => <>
  <T d="M6 4.5h7a2 2 0 0 1 2 2v14H4v-14a2 2 0 0 1 2-2Z" />
  <path d="M4 20.5v-14a2 2 0 0 1 2-2h7a2 2 0 0 1 2 2v14M15 9.5h3a2 2 0 0 1 2 2v9M2.5 20.5h19M7.5 8.5h4M7.5 12h4M7.5 15.5h4" /></>);
export const Building = make("Building", () => <>
  <T d="M7 3.5h10a2 2 0 0 1 2 2v15H5v-15a2 2 0 0 1 2-2Z" />
  <path d="M5 20.5v-15a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v15M3.5 20.5h17M9 7.5h1.5M13.5 7.5H15M9 11h1.5M13.5 11H15M10 20.5v-4h4v4" /></>);
export const Construction = make("Construction", () => <>
  <T d="M4 16.5C6 10.2 18 10.2 20 16.5Z" />
  <path d="M2.5 16.5h19M4 16.5v3.5M20 16.5v3.5M4 16.5C6 10.2 18 10.2 20 16.5M8.2 12.9v3.6M12 11.6v4.9M15.8 12.9v3.6" /></>);
export const Landmark = make("Landmark", () => <>
  <T d="M3.5 9.5 12 4.2l8.5 5.3Z" />
  <path d="M3.5 9.5 12 4.2l8.5 5.3ZM6 12v5.5M10 12v5.5M14 12v5.5M18 12v5.5M3.5 20.5h17" /></>);
export const Calculator = make("Calculator", () => <>
  <T d="M8.5 6h7a.8.8 0 0 1 .8.8v2.4a.8.8 0 0 1-.8.8h-7a.8.8 0 0 1-.8-.8V6.8a.8.8 0 0 1 .8-.8Z" />
  <rect x="4.5" y="2.8" width="15" height="18.4" rx="3" /><path d="M8.5 6h7a.8.8 0 0 1 .8.8v2.4a.8.8 0 0 1-.8.8h-7a.8.8 0 0 1-.8-.8V6.8a.8.8 0 0 1 .8-.8Z" />
  <Dot x={8.6} y={13.6} r={1} /><Dot x={12} y={13.6} r={1} /><Dot x={15.4} y={13.6} r={1} /><Dot x={8.6} y={17.2} r={1} /><Dot x={12} y={17.2} r={1} /><Dot x={15.4} y={17.2} r={1} /></>);
export const HandCoins = make("HandCoins", () => <>
  <T d="M15.5 3a3.8 3.8 0 1 1 0 7.6 3.8 3.8 0 0 1 0-7.6Z" />
  <circle cx="15.5" cy="6.8" r="3.8" /><path d="M15.5 5.3v3" />
  <path d="M2.5 14h3.2l4.3-1.5a2 2 0 0 1 1.6.1l3.5 1.9a1.4 1.4 0 0 1-1.2 2.5l-3-.9" />
  <path d="M2.5 20h4.8l6.6-1.8a3 3 0 0 0 1.2-.6l4.7-4.2a1.6 1.6 0 0 0-2-2.5l-2.6 2" /></>);
export const Archive = make("Archive", () => <>
  <T d="M4.5 4.5h15a1.5 1.5 0 0 1 1.5 1.5v1.5A1.5 1.5 0 0 1 19.5 9h-15A1.5 1.5 0 0 1 3 7.5V6a1.5 1.5 0 0 1 1.5-1.5Z" />
  <rect x="3" y="4.5" width="18" height="4.5" rx="1.5" /><path d="M5 9v9.5a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V9M10 13h4" /></>);
export const BarChart3 = make("BarChart3", () => <>
  <T d="M7 3.5h10a3 3 0 0 1 3 3v11a3 3 0 0 1-3 3H7a3 3 0 0 1-3-3v-11a3 3 0 0 1 3-3Z" />
  <rect x="4" y="3.5" width="16" height="17" rx="3" /><path d="M8.5 16.5v-3.5M12 16.5V8M15.5 16.5v-6" /></>);
const SHIELD = "M12 3 5 5.8v5.7c0 4.3 2.9 8.1 7 9.5 4.1-1.4 7-5.2 7-9.5V5.8L12 3Z";
export const Shield = make("Shield", () => <><T d={SHIELD} /><path d={SHIELD} /></>);
export const ShieldCheck = make("ShieldCheck", () => <><T d={SHIELD} /><path d={SHIELD} /><path d="M9 12.2l2.1 2.1 4-4.1" /></>);
export const ShieldAlert = make("ShieldAlert", () => <><T d={SHIELD} /><path d={SHIELD} /><path d="M12 8v4.5" /><Dot x={12} y={15.6} /></>);
export const ShieldOff = make("ShieldOff", () => <><T d={SHIELD} /><path d={SHIELD} /><path d="M3.5 3.5l17 17" /></>);
export const History = make("History", () => <>
  <T d="M12 3.5a8.5 8.5 0 1 1 0 17 8.5 8.5 0 0 1 0-17Z" />
  <path d="M3.5 12a8.5 8.5 0 1 0 2.5-6M3.5 4.2v3.6h3.6M12 8v4.4l3 1.9" /></>);
const HEAD = (x: number, y: number, r: number) => `M${x} ${y - r}a${r} ${r} 0 1 1 0 ${2 * r} ${r} ${r} 0 0 1 0-${2 * r}Z`;
export const User = make("User", () => <><T d={HEAD(12, 8, 4)} /><path d={HEAD(12, 8, 4)} /><path d="M4.5 20.5c.8-3.8 3.7-6 7.5-6s6.7 2.2 7.5 6" /></>);
export const Users = make("Users", () => <>
  <T d={HEAD(9, 8, 3.6)} /><path d={HEAD(9, 8, 3.6)} /><path d="M2.8 19.5c.7-3.3 3.1-5.1 6.2-5.1s5.5 1.8 6.2 5.1M15.6 4.6a3.5 3.5 0 0 1 0 6.8M17.8 14.6c1.8.7 3 2.4 3.4 4.9" /></>);
const PERSON = <><T d={HEAD(10, 8, 3.8)} /><path d={HEAD(10, 8, 3.8)} /><path d="M3 20c.8-3.6 3.5-5.6 7-5.6 1.4 0 2.6.3 3.6.9" /></>;
export const UserCheck = make("UserCheck", () => <>{PERSON}<path d="M15.5 17.5l2 2 4-4" /></>);
export const UserPlus = make("UserPlus", () => <>{PERSON}<path d="M18.5 14v6M15.5 17h6" /></>);
export const UserX = make("UserX", () => <>{PERSON}<path d="M16 15l4.5 4.5M20.5 15 16 19.5" /></>);
export const Settings = make("Settings", () => <><T d="M12 8.6a3.4 3.4 0 1 1 0 6.8 3.4 3.4 0 0 1 0-6.8Z" /><path d={GEAR} /><circle cx="12" cy="12" r="3.4" /></>);
export const LifeBuoy = make("LifeBuoy", () => <>
  <T d="M12 3a9 9 0 1 1 0 18 9 9 0 0 1 0-18Zm0 5a4 4 0 1 0 0 8 4 4 0 0 0 0-8Z" />
  <circle cx="12" cy="12" r="9" /><circle cx="12" cy="12" r="4" /><path d="M5.6 5.6l3.6 3.6M14.8 14.8l3.6 3.6M18.4 5.6l-3.6 3.6M9.2 14.8l-3.6 3.6" /></>);
const BELL = "M6 16.5V11a6 6 0 0 1 12 0v5.5l1.5 2h-15Z";
export const Bell = make("Bell", () => <><T d={BELL} /><path d={BELL} /><path d="M10 21a2.1 2.1 0 0 0 4 0" /></>);
export const BellOff = make("BellOff", () => <><T d={BELL} /><path d={BELL} /><path d="M10 21a2.1 2.1 0 0 0 4 0M3.5 3.5l17 17" /></>);
export const Search = make("Search", () => <><T d="M10.5 4a6.5 6.5 0 1 1 0 13 6.5 6.5 0 0 1 0-13Z" /><circle cx="10.5" cy="10.5" r="6.5" /><path d="M15.4 15.4 20 20" /></>);
export const ScanSearch = make("ScanSearch", () => <>
  <path d="M3.5 8V6a2.5 2.5 0 0 1 2.5-2.5h2M16 3.5h2A2.5 2.5 0 0 1 20.5 6v2M20.5 16v2a2.5 2.5 0 0 1-2.5 2.5h-2M8 20.5H6A2.5 2.5 0 0 1 3.5 18v-2" />
  <T d="M11.5 8a3.5 3.5 0 1 1 0 7 3.5 3.5 0 0 1 0-7Z" /><circle cx="11.5" cy="11.5" r="3.5" /><path d="M14 14l2.5 2.5" /></>);

// ---------------- Files & documents ----------------
const DOC = "M13.8 3.5H7.5a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2h9a2 2 0 0 0 2-2V8.2Z";
const DOCF = "M13.8 3.5v4.7h4.7";
export const FileText = make("FileText", () => <><T d={DOC} /><path d={DOC} /><path d={DOCF} /><path d="M9 12.5h6M9 16h4" /></>);
export const FileBarChart = make("FileBarChart", () => <><T d={DOC} /><path d={DOC} /><path d={DOCF} /><path d="M9.2 17v-2.5M12 17v-5M14.8 17v-3.5" /></>);
export const FilePlus2 = make("FilePlus2", () => <><T d={DOC} /><path d={DOC} /><path d={DOCF} /><path d="M12 11.5v5M9.5 14h5" /></>);
export const FileQuestion = make("FileQuestion", () => <><T d={DOC} /><path d={DOC} /><path d={DOCF} /><path d="M10.2 12a1.9 1.9 0 0 1 3.7.6c0 1.3-1.9 1.5-1.9 2.7" /><Dot x={12} y={17.6} r={1} /></>);
export const FileSpreadsheet = make("FileSpreadsheet", () => <><T d={DOC} /><path d={DOC} /><path d={DOCF} /><path d="M8.5 11.5h7v6h-7ZM8.5 14.5h7M12 11.5v6" /></>);
export const Download = make("Download", () => <><T d="M4 15.5h16v2a2.5 2.5 0 0 1-2.5 2.5h-11A2.5 2.5 0 0 1 4 17.5Z" /><path d="M4 15.5v2A2.5 2.5 0 0 0 6.5 20h11a2.5 2.5 0 0 0 2.5-2.5v-2M12 3.8v11M7.5 10.3l4.5 4.5 4.5-4.5" /></>);
export const Upload = make("Upload", () => <><T d="M4 15.5h16v2a2.5 2.5 0 0 1-2.5 2.5h-11A2.5 2.5 0 0 1 4 17.5Z" /><path d="M4 15.5v2A2.5 2.5 0 0 0 6.5 20h11a2.5 2.5 0 0 0 2.5-2.5v-2M12 14.8v-11M7.5 8.3 12 3.8l4.5 4.5" /></>);
const CLOUD = "M7 18.5a4.5 4.5 0 0 1-.6-9 6 6 0 0 1 11.4 1.6 3.8 3.8 0 0 1-.3 7.4";
export const UploadCloud = make("UploadCloud", () => <><T d={`${CLOUD}Z`} /><path d={CLOUD} /><path d="M12 20.5v-7.5M9 16l3-3 3 3" /></>);
export const Printer = make("Printer", () => <>
  <T d="M5.5 9h13a2 2 0 0 1 2 2v5h-17v-5a2 2 0 0 1 2-2Z" />
  <path d="M7 9V4.5h10V9M7 16H5.5a2 2 0 0 1-2-2v-3a2 2 0 0 1 2-2h13a2 2 0 0 1 2 2v3a2 2 0 0 1-2 2H17M7 13.5h10v6.5H7Z" /></>);
export const Save = make("Save", () => <>
  <T d="M6 3.5h9.8l4.7 4.7V18a2.5 2.5 0 0 1-2.5 2.5H6A2.5 2.5 0 0 1 3.5 18V6A2.5 2.5 0 0 1 6 3.5Z" />
  <path d="M6 3.5h9.8l4.7 4.7V18a2.5 2.5 0 0 1-2.5 2.5H6A2.5 2.5 0 0 1 3.5 18V6A2.5 2.5 0 0 1 6 3.5ZM8 3.5v4h7v-4M7.5 20.5v-6h9v6" /></>);
export const Trash2 = make("Trash2", () => <>
  <T d="M6 7h12l-.9 12.1a2 2 0 0 1-2 1.9H8.9a2 2 0 0 1-2-1.9Z" />
  <path d="M4 7h16M9.5 7V4.5h5V7M6 7l.9 12.1a2 2 0 0 0 2 1.9h6.2a2 2 0 0 0 2-1.9L18 7M10 11v6M14 11v6" /></>);
export const Pencil = make("Pencil", () => <>
  <T d="M5 19l.9-4.2 10-10a2 2 0 0 1 2.8 0l.5.5a2 2 0 0 1 0 2.8l-10 10Z" />
  <path d="M5 19l.9-4.2 10-10a2 2 0 0 1 2.8 0l.5.5a2 2 0 0 1 0 2.8l-10 10ZM13.8 6.9l3.3 3.3M4 21h16" /></>);
export const ImagePlus = make("ImagePlus", () => <>
  <T d="M6 4h9v5h5v9a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2Z" />
  <path d="M20 11.5V18a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h6.5M4 16l4.5-4.5 3 3 2-2L20 18.5M18.5 2.5v6M15.5 5.5h6" /><Dot x={8.8} y={8.3} r={1.3} /></>);
export const Camera = make("Camera", () => <>
  <T d="M5 7h3l1.6-2.3h4.8L16 7h3a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V9a2 2 0 0 1 2-2Z" />
  <path d="M5 7h3l1.6-2.3h4.8L16 7h3a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V9a2 2 0 0 1 2-2Z" /><circle cx="12" cy="13" r="3.6" /></>);

// ---------------- Actions ----------------
export const Eye = make("Eye", () => <><T d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12Z" /><path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12Z" /><circle cx="12" cy="12" r="3" /></>);
export const EyeOff = make("EyeOff", () => <><path d="M9.9 5.8A9.6 9.6 0 0 1 12 5.5c6 0 9.5 6.5 9.5 6.5a17 17 0 0 1-2.4 3.2M6.4 7.1C3.9 8.8 2.5 12 2.5 12S6 18.5 12 18.5c1.7 0 3.2-.5 4.4-1.2M9.9 9.9a3 3 0 0 0 4.2 4.2M3.5 3.5l17 17" /></>);
export const ExternalLink = make("ExternalLink", () => <><path d="M18.5 13.5v4a2.5 2.5 0 0 1-2.5 2.5H6.5A2.5 2.5 0 0 1 4 17.5V8a2.5 2.5 0 0 1 2.5-2.5h4M14 4h6v6M20 4l-9 9" /></>);
export const Link2 = make("Link2", () => <><T d="M8 8.5h3v7H8a3.5 3.5 0 0 1 0-7Z" /><path d="M10 15.5H8a3.5 3.5 0 0 1 0-7h2M14 8.5h2a3.5 3.5 0 0 1 0 7h-2M8.5 12h7" /></>);
export const Unlink = make("Unlink", () => <><path d="M10 15.5H8a3.5 3.5 0 0 1 0-7h2M14 8.5h2a3.5 3.5 0 0 1 0 7h-2M12 3.5v2.5M12 18v2.5M4.5 4.5l2 2M19.5 19.5l-2-2" /></>);
export const LogOut = make("LogOut", () => <><T d="M6.5 4.5H10v15H6.5a2 2 0 0 1-2-2v-11a2 2 0 0 1 2-2Z" /><path d="M10 4.5H6.5a2 2 0 0 0-2 2v11a2 2 0 0 0 2 2H10M14.5 8l4 4-4 4M18.5 12H9.5" /></>);
export const Send = make("Send", () => <><T d="M20.5 3.5 3.5 10.6l6.8 3.1 3.1 6.8Z" /><path d="M20.5 3.5 3.5 10.6l6.8 3.1 3.1 6.8ZM20.5 3.5l-10.2 10.2" /></>);
export const Play = make("Play", () => <><T d="M7.5 5.2v13.6a1 1 0 0 0 1.5.9l10.5-6.8a1 1 0 0 0 0-1.8L9 4.3a1 1 0 0 0-1.5.9Z" /><path d="M7.5 5.2v13.6a1 1 0 0 0 1.5.9l10.5-6.8a1 1 0 0 0 0-1.8L9 4.3a1 1 0 0 0-1.5.9Z" /></>);
export const PlayCircle = make("PlayCircle", () => <><path d={CIRCLE} /><T d="M10 8.6v6.8a.6.6 0 0 0 .9.5l5.2-3.4a.6.6 0 0 0 0-1L10.9 8.1a.6.6 0 0 0-.9.5Z" /><path d="M10 8.6v6.8a.6.6 0 0 0 .9.5l5.2-3.4a.6.6 0 0 0 0-1L10.9 8.1a.6.6 0 0 0-.9.5Z" /></>);
export const RefreshCw = make("RefreshCw", () => <><path d="M20 11a8 8 0 0 0-14.3-4.3L4 8.5M4 13a8 8 0 0 0 14.3 4.3L20 15.5M4 4v4.5h4.5M20 20v-4.5h-4.5" /></>);
export const RotateCcw = make("RotateCcw", () => <><path d="M4 12a8 8 0 1 0 2.4-5.7L4 8.5M4 4v4.5h4.5" /></>);
export const Shuffle = make("Shuffle", () => <><path d="M3.5 7H7c4.5 0 5.5 10 10 10h3.5M3.5 17H7c1.5 0 2.6-1.1 3.4-2.6M13.6 9.6C14.4 8.1 15.5 7 17 7h3.5M18 4.5 20.5 7 18 9.5M18 14.5l2.5 2.5-2.5 2.5" /></>);
export const SlidersHorizontal = make("SlidersHorizontal", () => <><path d="M4 7h9M17 7h3M4 17h3M11 17h9" /><T d="M15 4.8a2.2 2.2 0 1 1 0 4.4 2.2 2.2 0 0 1 0-4.4ZM9 14.8a2.2 2.2 0 1 1 0 4.4 2.2 2.2 0 0 1 0-4.4Z" /><circle cx="15" cy="7" r="2.2" /><circle cx="9" cy="17" r="2.2" /></>);
const FUNNEL = "M4 4.5h16l-6 7.3v5.4l-4 2.3v-7.7Z";
export const FilterX = make("FilterX", () => <><T d={FUNNEL} /><path d={FUNNEL} /><path d="M17 15l4 4M21 15l-4 4" /></>);
export const Columns3 = make("Columns3", () => <><T d="M9.3 4h5.4v16H9.3Z" /><rect x="3.5" y="4" width="17" height="16" rx="2.5" /><path d="M9.3 4v16M14.7 4v16" /></>);
export const KeyRound = make("KeyRound", () => <><T d="M15 3.5a5.5 5.5 0 1 1-4.2 9.1L4.5 19v1.5h3V19H9v-1.5h1.5l1.6-1.6A5.5 5.5 0 0 1 15 3.5Z" /><path d="M15 3.5a5.5 5.5 0 1 1-4.2 9.1L4.5 19v1.5h3V19H9v-1.5h1.5l1.6-1.6" /><Dot x={16} y={8} r={1.3} /></>);
export const MailCheck = make("MailCheck", () => <><T d="M5 5h14a2 2 0 0 1 2 2v6.5H3V7a2 2 0 0 1 2-2Z" /><path d="M21 12V7a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v10a2 2 0 0 0 2 2h7.5M3.5 6.5 12 12.5l8.5-6M15.5 18l2 2 4-4" /></>);
export const MessageSquarePlus = make("MessageSquarePlus", () => <><T d="M6 4h12a2.5 2.5 0 0 1 2.5 2.5v8A2.5 2.5 0 0 1 18 17H9l-4.5 3.5V6.5A2.5 2.5 0 0 1 6 4Z" /><path d="M6 4h12a2.5 2.5 0 0 1 2.5 2.5v8A2.5 2.5 0 0 1 18 17H9l-4.5 3.5V6.5A2.5 2.5 0 0 1 6 4ZM12 7.5v6M9 10.5h6" /></>);
export const Sparkles = make("Sparkles", () => <><T d={starPath(10, 13, 8)} /><path d={starPath(10, 13, 8)} /><path d={starPath(18.5, 5.5, 3.2, 0.3)} /></>);

// ---------------- Time & measurement ----------------
export const Clock = make("Clock", () => <><T d={CIRCLE} /><path d={CIRCLE} /><path d="M12 7.5V12l3 2" /></>);
export const Timer = make("Timer", () => <><T d="M12 5.5a7.5 7.5 0 1 1 0 15 7.5 7.5 0 0 1 0-15Z" /><circle cx="12" cy="13" r="7.5" /><path d="M10 2.5h4M12 13V9.5M18 6.5l1.3-1.3" /></>);
export const Hourglass = make("Hourglass", () => <><T d="M8 18.5c0-3 4-4.5 4-6.5 0 2 4 3.5 4 6.5Z" /><path d="M6 3.5h12M6 20.5h12M7.5 3.5c0 4 4.5 5.5 4.5 8.5s-4.5 4.5-4.5 8.5M16.5 3.5c0 4-4.5 5.5-4.5 8.5s4.5 4.5 4.5 8.5" /></>);
const CAL = "M5.5 5h13a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2Z";
export const CalendarRange = make("CalendarRange", () => <><T d="M3.5 7a2 2 0 0 1 2-2h13a2 2 0 0 1 2 2v3h-17Z" /><path d={CAL} /><path d="M3.5 10h17M8 3v4M16 3v4M7 14h4M13 17h4" /></>);
export const CalendarClock = make("CalendarClock", () => <><T d="M3.5 7a2 2 0 0 1 2-2h13a2 2 0 0 1 2 2v3h-17Z" /><path d="M20.5 11V7a2 2 0 0 0-2-2h-13a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h5M3.5 10h17M8 3v4M16 3v4" /><circle cx="17" cy="17" r="4" /><path d="M17 15.3V17l1.2.8" /></>);
export const Target = make("Target", () => <><T d="M12 7.5a4.5 4.5 0 1 1 0 9 4.5 4.5 0 0 1 0-9Z" /><circle cx="12" cy="12" r="8.5" /><circle cx="12" cy="12" r="4.5" /><Dot x={12} y={12} r={1.4} /></>);
export const Gauge = make("Gauge", () => <><T d="M3.5 15a8.5 8.5 0 0 1 17 0Z" /><path d="M3.5 15a8.5 8.5 0 0 1 17 0M12 15l4-4.5M6.5 18.5h11" /><Dot x={12} y={15} r={1.4} /></>);
export const Activity = make("Activity", () => <><path d="M2.5 12.5h4l2.6-6.5 4.6 12 2.6-5.5h5.2" /></>);

// ---------------- Finance ----------------
export const Wallet = make("Wallet", () => <><T d="M15 10.5h5.5v5H15a2.5 2.5 0 0 1 0-5Z" /><path d="M18.5 7V5.5a2 2 0 0 0-2-2h-10a3 3 0 0 0 0 6M3.5 6.5v11a3 3 0 0 0 3 3h12a2 2 0 0 0 2-2v-9a2 2 0 0 0-2-2h-12M15 10.5h5.5v5H15a2.5 2.5 0 0 1 0-5Z" /></>);
export const DollarSign = make("DollarSign", () => <><T d={CIRCLE} /><path d={CIRCLE} /><path d="M14.6 9.2c-.4-1-1.4-1.7-2.6-1.7-1.6 0-2.7.9-2.7 2.2 0 2.8 5.4 1.6 5.4 4.6 0 1.3-1.2 2.2-2.7 2.2-1.3 0-2.4-.7-2.8-1.8M12 6v1.5M12 16.5V18" /></>);
export const TrendingDown = make("TrendingDown", () => <><T d="M3 7l6.5 6.5 3.5-3.5 8 8V21H3Z" /><path d="M3 7l6.5 6.5 3.5-3.5 7.5 7.5M14.5 17.5h6v-6" /></>);
export const Layers = make("Layers", () => <><T d="M12 3.5 21 8l-9 4.5L3 8Z" /><path d="M12 3.5 21 8l-9 4.5L3 8ZM3 12l9 4.5 9-4.5M3 16l9 4.5 9-4.5" /></>);
export const Briefcase = make("Briefcase", () => <><T d="M5 7.5h14a2 2 0 0 1 2 2v3H3v-3a2 2 0 0 1 2-2Z" /><rect x="3" y="7.5" width="18" height="12.5" rx="2" /><path d="M9 7.5V5.5a1.5 1.5 0 0 1 1.5-1.5h3A1.5 1.5 0 0 1 15 5.5v2M3 12.5h18M12 11.5v2" /></>);
export const BookOpen = make("BookOpen", () => <><T d="M12 6.5C10 5 7 4.5 3.5 4.8v13c3.5-.3 6.5.2 8.5 1.7Z" /><path d="M12 6.5C10 5 7 4.5 3.5 4.8v13c3.5-.3 6.5.2 8.5 1.7 2-1.5 5-2 8.5-1.7v-13C17 4.5 14 5 12 6.5ZM12 6.5v13" /></>);
const CLIP = "M8 4.5H6.5a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2h11a2 2 0 0 0 2-2v-13a2 2 0 0 0-2-2H16";
const CLIPTOP = "M9.5 3h5a1 1 0 0 1 1 1v1.5a1 1 0 0 1-1 1h-5a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1Z";
export const ClipboardCheck = make("ClipboardCheck", () => <><T d={CLIPTOP} /><path d={CLIP} /><path d={CLIPTOP} /><path d="M9 14l2 2 4-4" /></>);
export const ClipboardList = make("ClipboardList", () => <><T d={CLIPTOP} /><path d={CLIP} /><path d={CLIPTOP} /><path d="M11 11.5h5M11 15.5h5" /><Dot x={8.3} y={11.5} r={1} /><Dot x={8.3} y={15.5} r={1} /></>);
export const ClipboardPlus = make("ClipboardPlus", () => <><T d={CLIPTOP} /><path d={CLIP} /><path d={CLIPTOP} /><path d="M12 11v6M9 14h6" /></>);

// ---------------- Infrastructure & environment ----------------
export const Droplets = make("Droplets", () => <><T d="M9 3.5s5.5 5.8 5.5 9.8a5.5 5.5 0 0 1-11 0C3.5 9.3 9 3.5 9 3.5Z" /><path d="M9 3.5s5.5 5.8 5.5 9.8a5.5 5.5 0 0 1-11 0C3.5 9.3 9 3.5 9 3.5ZM17.5 8.5s3 3.2 3 5.5a3 3 0 0 1-3 3" /></>);
export const Waves = make("Waves", () => <><path d="M2.5 7c1.6 0 1.6-1.5 3.2-1.5S7.3 7 8.9 7s1.6-1.5 3.1-1.5S13.6 7 15.2 7s1.6-1.5 3.1-1.5S19.9 7 21.5 7M2.5 12c1.6 0 1.6-1.5 3.2-1.5S7.3 12 8.9 12s1.6-1.5 3.1-1.5 1.6 1.5 3.2 1.5 1.6-1.5 3.1-1.5S19.9 12 21.5 12M2.5 17c1.6 0 1.6-1.5 3.2-1.5S7.3 17 8.9 17s1.6-1.5 3.1-1.5 1.6 1.5 3.2 1.5 1.6-1.5 3.1-1.5S19.9 17 21.5 17" /></>);
export const Trees = make("Trees", () => <><T d="M8 3 3.5 11h2.5L3 16h10l-3-5h2.5Z" /><path d="M8 3 3.5 11h2.5L3 16h10l-3-5h2.5ZM8 16v4.5M16.5 7a4 4 0 0 1 4 4c0 2.6-2 4.5-4 4.5h-1M17 15.5v5M3 20.5h18" /></>);
export const Route = make("Route", () => <><T d="M6 15.5a3 3 0 1 1 0 6 3 3 0 0 1 0-6Z" /><circle cx="6" cy="18.5" r="3" /><circle cx="18" cy="5.5" r="3" /><path d="M9 18.5h7.5a3.5 3.5 0 0 0 0-7h-9a3.5 3.5 0 0 1 0-7H15" /></>);
export const TrafficCone = make("TrafficCone", () => <><T d="M9.8 4h4.4l4.3 14.5h-13Z" /><path d="M9.8 4h4.4l4.3 14.5h-13ZM3 20.5h18M8.2 10h7.6M6.8 14.5h10.4" /></>);
export const FlaskConical = make("FlaskConical", () => <><T d="M7.2 15h9.6l2.4 4a1 1 0 0 1-.9 1.5H5.7a1 1 0 0 1-.9-1.5Z" /><path d="M9.5 3.5v6L4.8 19a1 1 0 0 0 .9 1.5h12.6a1 1 0 0 0 .9-1.5l-4.7-9.5v-6M8 3.5h8M7.2 15h9.6" /></>);

// ---------------- Theme ----------------
export const Sun = make("Sun", () => <><T d="M12 7.5a4.5 4.5 0 1 1 0 9 4.5 4.5 0 0 1 0-9Z" /><circle cx="12" cy="12" r="4.5" /><path d="M12 2.5v2M12 19.5v2M4.6 4.6 6 6M18 18l1.4 1.4M2.5 12h2M19.5 12h2M4.6 19.4 6 18M18 6l1.4-1.4" /></>);
export const Moon = make("Moon", () => <><T d="M20 14.5A8.5 8.5 0 1 1 9.5 4a7 7 0 0 0 10.5 10.5Z" /><path d="M20 14.5A8.5 8.5 0 1 1 9.5 4a7 7 0 0 0 10.5 10.5Z" /></>);
export const Monitor = make("Monitor", () => <><T d="M5 4h14a2 2 0 0 1 2 2v8.5H3V6a2 2 0 0 1 2-2Z" /><rect x="3" y="4" width="18" height="13" rx="2" /><path d="M8.5 20.5h7M12 17v3.5" /></>);
