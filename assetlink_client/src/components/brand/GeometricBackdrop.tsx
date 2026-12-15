/**
 * GeometricBackdrop — workspace background (concept C): soft gradient orbs plus crisp
 * outline shapes (rings, hexagons, rotated squares, plus marks, dot grids, a striped pill,
 * a wave). Shapes sit mostly toward the edges so they show in margins and gaps without
 * competing with data. Colors come from theme tokens; motion is slow and stops when the
 * user prefers reduced motion.
 */
import type { CSSProperties, ReactNode } from "react";
import { cn } from "@/utils/format";

function Shape({ x, y, size, children, className, style }: { x: string; y: string; size: number; children: ReactNode; className?: string; style?: CSSProperties }) {
  return (
    <svg className={cn("al-geo-shape absolute", className)} style={{ left: x, top: y, width: size, height: size, ...style }} viewBox="0 0 100 100" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
      {children}
    </svg>
  );
}
const hex = (cx: number, cy: number, r: number) =>
  Array.from({ length: 6 }, (_, i) => { const a = (Math.PI / 3) * i; return `${i ? "L" : "M"}${(cx + r * Math.cos(a)).toFixed(1)} ${(cy + r * Math.sin(a)).toFixed(1)}`; }).join("") + "Z";
const Plus = ({ x, y, d = 0 }: { x: string; y: string; d?: number }) => (
  <Shape x={x} y={y} size={22} className="al-geo-twinkle" style={{ animationDelay: `${d}s` }}><path d="M50 18v64M18 50h64" strokeWidth="9" /></Shape>
);

export function GeometricBackdrop({ className }: { className?: string }) {
  return (
    <div aria-hidden className={cn("al-geo pointer-events-none fixed bottom-0 right-0 top-16 z-0 overflow-hidden", className)}>
      {/* soft gradient orbs */}
      <div className="al-geo-orb al-geo-orb-a" />
      <div className="al-geo-orb al-geo-orb-b" />
      <div className="al-geo-orb al-geo-orb-c" />

      {/* dot grids */}
      <div className="al-geo-dots absolute" style={{ left: "2.5%", top: "34%", width: 150, height: 110 }} />
      <div className="al-geo-dots absolute opacity-80" style={{ right: "6%", top: "4%", width: 130, height: 90 }} />

      {/* outline shapes */}
      <Shape x="2%" y="72%" size={46} className="al-geo-float"><path d="M50 14L88 80H12Z" /></Shape>
      <Shape x="58%" y="50%" size={110} className="al-geo-spin"><path d={hex(42, 50, 38)} /><path d={hex(80, 66, 18)} strokeWidth="2.6" /></Shape>
      <Shape x="84%" y="42%" size={110} className="al-geo-float-slow"><rect x="16" y="16" width="68" height="68" rx="16" transform="rotate(18 50 50)" className="al-geo-fill" /></Shape>
      <Shape x="70%" y="72%" size={150} className="al-geo-float-slow" style={{ animationDelay: "-3s" }}><circle cx="50" cy="50" r="44" strokeWidth="1.6" /><circle cx="50" cy="50" r="30" strokeWidth="8" className="al-geo-soft" /></Shape>
      <Shape x="40%" y="86%" size={70} className="al-geo-spin" style={{ animationDuration: "80s" }}><path d={hex(50, 50, 40)} strokeWidth="2.4" /></Shape>
      <div className="al-geo-stripes absolute" style={{ left: "28%", top: "74%", width: 180, height: 40 }} />
      <svg className="al-geo-shape al-geo-wave absolute" style={{ left: "46%", bottom: "4%", width: 360, height: 60 }} viewBox="0 0 360 60" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round">
        <path d="M0 40q45-36 90 0t90 0t90 0t90 0" />
      </svg>

      {/* accents */}
      <Plus x="93%" y="20%" /><Plus x="50%" y="66%" d={1.2} /><Plus x="7%" y="58%" d={2.4} /><Plus x="96%" y="56%" d={0.6} /><Plus x="58%" y="91%" d={1.8} /><Plus x="62%" y="38%" d={3} />
      <span className="al-geo-dot al-geo-dot-warm absolute" style={{ left: "77%", top: "27%" }} />
      <span className="al-geo-dot absolute" style={{ left: "10%", top: "53%" }} />
      <span className="al-geo-dot absolute" style={{ left: "66%", top: "60%", width: 6, height: 6 }} />
    </div>
  );
}
