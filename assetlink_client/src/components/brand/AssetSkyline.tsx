/**
 * AssetSkyline — custom line illustration of a public asset portfolio:
 * city hall, administration tower, suspension bridge over a river, water tower,
 * fire station, park and a wind turbine, with asset-register tags pinned to each.
 * Draws in currentColor, so it adapts to light/dark themes via the parent's text color.
 * Motion (traffic, river, windows, turbine, tag pulses) is CSS-driven and respects reduced motion.
 */
import { cn } from "@/utils/format";

const GROUND = 230;

// Distant skyline silhouette (deterministic pseudo-random heights).
const BACK = Array.from({ length: 40 }, (_, i) => {
  const w = 22 + ((i * 37) % 19);
  const h = 38 + ((i * 53) % 74);
  return { x: i * 31 - 6, w, h };
});

/** Named crops of the scene for page headers. */
export const SCENES = {
  full: "0 0 1200 262",
  civic: "28 40 316 222",
  bridge: "346 70 390 192",
  water: "740 30 120 232",
  fire: "838 92 180 170",
  park: "1000 70 220 192",
  tower: "236 30 110 232",
  city: "28 40 820 222",
} as const;
export type SceneKey = keyof typeof SCENES;

// Suspension cable between the towers: quadratic (441,135) → ctrl (530,235) → (619,135).
const cableY = (x: number) => {
  const t = (x - 441) / (619 - 441);
  return (1 - t) * (1 - t) * 135 + 2 * t * (1 - t) * 235 + t * t * 135;
};
const HANGERS = Array.from({ length: 15 }, (_, i) => 452 + i * 11);
const SIDE_HANGERS_L = [380, 400, 420];
const SIDE_HANGERS_R = [640, 660, 680, 700];
const sideY = (x: number, left: boolean) => (left ? 205 - ((x - 360) / 81) * 70 : 135 + ((x - 619) / 101) * 70);

function Tag({ x, y, label, ax, ay, delay = 0 }: { x: number; y: number; label: string; ax: number; ay: number; delay?: number }) {
  const w = label.length * 6.1 + 14;
  return (
    <g className="al-sky-tag" style={{ animationDelay: `${delay}s` }}>
      <path d={`M${ax} ${ay}L${x + w / 2} ${y + 16}`} strokeDasharray="2 3" opacity=".7" />
      <circle cx={ax} cy={ay} r="2.6" className="al-sky-fill" stroke="none" />
      <circle cx={ax} cy={ay} r="6" className="al-sky-ping" fill="none" />
      <rect x={x} y={y} width={w} height="16" rx="8" className="al-sky-tagbg" />
      <text x={x + 7} y={y + 11.4} className="al-sky-text">{label}</text>
    </g>
  );
}

export function AssetSkyline({ className, animated = true, tags = true, scene = "full", align = "xMidYMax", sky = true }: { className?: string; animated?: boolean; tags?: boolean; scene?: SceneKey; align?: string; sky?: boolean }) {
  return (
    <svg viewBox={SCENES[scene]} preserveAspectRatio={`${align} meet`} className={cn("al-sky", animated && "al-sky-anim", className)} aria-hidden fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
      {sky && (
        <g className="al-sky-atmos">
          {/* sun (light theme) */}
          <g className="al-sky-sun">
            <circle cx="690" cy="58" r="40" className="al-sky-halo" stroke="none" />
            <circle cx="690" cy="58" r="20" className="al-sky-sunfill" stroke="none" />
            {Array.from({ length: 12 }, (_, i) => { const a = (i * Math.PI) / 6; return <path key={i} d={`M${(690 + Math.cos(a) * 27).toFixed(1)} ${(58 + Math.sin(a) * 27).toFixed(1)}L${(690 + Math.cos(a) * 34).toFixed(1)} ${(58 + Math.sin(a) * 34).toFixed(1)}`} className="al-sky-ray" />; })}
          </g>
          {/* moon + stars (dark theme) */}
          <g className="al-sky-moon">
            <circle cx="690" cy="58" r="40" className="al-sky-halo" stroke="none" />
            <path d="M700 38a22 22 0 1 0 12 34 18 18 0 1 1-12-34Z" className="al-sky-moonfill" stroke="none" />
            {[[90, 40], [210, 22], [330, 52], [470, 28], [560, 70], [820, 24], [930, 56], [1050, 30], [1160, 48], [400, 90], [1000, 96]].map(([x, y], i) => (
              <circle key={i} cx={x} cy={y} r={i % 3 === 0 ? 1.8 : 1.2} className="al-sky-star" stroke="none" style={{ animationDelay: `${(i * 0.7) % 4}s` }} />
            ))}
          </g>
          {/* clouds */}
          {[[120, 70, 1], [880, 44, 0.8], [470, 104, 0.65]].map(([x, y, k], i) => (
            <g key={i} className="al-sky-cloud" style={{ animationDelay: `${-i * 9}s`, animationDuration: `${50 + i * 14}s` }}>
              <path transform={`translate(${x} ${y}) scale(${k})`} className="al-sky-cloudfill" d="M0 22a14 14 0 0 1 14-14 20 20 0 0 1 37-4 15 15 0 0 1 22 13 9 9 0 0 1 0 18H8A9 9 0 0 1 0 22Z" />
            </g>
          ))}
          {/* birds */}
          <g className="al-sky-birds">
            <path d="M300 64q6-6 12 0q6-6 12 0M332 54q4-4 8 0q4-4 8 0M318 78q4-4 8 0q4-4 8 0" strokeWidth="1.4" />
          </g>
        </g>
      )}
      {/* distant skyline */}
      <g className="al-sky-back">
        {BACK.map((b, i) => <rect key={i} x={b.x} y={GROUND - b.h} width={b.w} height={b.h} rx="1.5" />)}
      </g>
      {/* ground + road */}
      <path d={`M0 ${GROUND}H372M708 ${GROUND}H1200`} />
      <path d={`M0 ${GROUND + 10}H372M708 ${GROUND + 10}H1200`} opacity=".35" strokeDasharray="10 8" className="al-sky-road" />

      {/* City Hall */}
      <path className="al-sky-tone" d={`M50 150H210V${GROUND}H50Z`} />
      <path d={`M40 150L130 108L220 150ZM50 150V${GROUND}M210 150V${GROUND}M46 ${GROUND - 6}H214M42 ${GROUND}H218`} />
      <path d="M115 108V92M115 92h18l-4 5 4 5h-18" />
      {[72, 96, 120, 144, 168, 190].map((x) => <path key={x} d={`M${x} 160V${GROUND - 10}`} />)}
      <path d="M122 126a8 8 0 0 1 16 0" opacity=".7" />

      {/* Administration tower */}
      <path className="al-sky-tone" d={`M248 72H328V${GROUND}H248Z`} />
      <path d={`M248 ${GROUND}V72H328V${GROUND}M262 72V60H314V72M288 60V44`} />
      {Array.from({ length: 7 }, (_, r) => [0, 1, 2, 3].map((c) => (
        <rect key={`${r}-${c}`} x={258 + c * 17} y={84 + r * 19} width="9" height="11" rx="1.5" className={cn("al-sky-win", (r * 4 + c) % 5 === 0 && "al-sky-win-on")} style={{ animationDelay: `${((r * 7 + c * 3) % 11) * 0.45}s` }} />
      )))}
      <path d={`M280 ${GROUND}V${GROUND - 18}H296V${GROUND}`} />

      {/* River */}
      <path className="al-sky-tone" d={`M372 ${GROUND}H708V262H372Z`} />
      {[0, 1, 2].map((i) => (
        <path key={i} className="al-sky-wave" style={{ animationDelay: `${-i * 1.3}s` }} d={`M${385 + i * 14} ${GROUND + 9 + i * 9}q15 -5 30 0t30 0t30 0t30 0t30 0t30 0t30 0t30 0t30 0`} opacity={0.6 - i * 0.12} />
      ))}

      {/* Suspension bridge */}
      <path d="M352 205H728M352 211H728" />
      <path d="M436 205V131h10v74M614 205V131h10v74M436 150h10M614 150h10" />
      <path d="M360 205C395 190 425 160 441 135Q530 235 619 135C635 160 665 190 720 205" />
      {HANGERS.map((x) => <path key={x} d={`M${x} ${cableY(x).toFixed(1)}V205`} opacity=".75" />)}
      {SIDE_HANGERS_L.map((x) => <path key={x} d={`M${x} ${sideY(x, true).toFixed(1)}V205`} opacity=".6" />)}
      {SIDE_HANGERS_R.map((x) => <path key={x} d={`M${x} ${sideY(x, false).toFixed(1)}V205`} opacity=".6" />)}
      <path d={`M372 211L380 ${GROUND}M708 211L700 ${GROUND}`} opacity=".7" />
      {/* traffic */}
      <g className="al-sky-car"><rect x="0" y="196" width="18" height="7" rx="3" className="al-sky-fill" stroke="none" /></g>
      <g className="al-sky-car al-sky-car-2"><rect x="0" y="197" width="13" height="6" rx="3" className="al-sky-fill2" stroke="none" /></g>

      {/* Water tower */}
      <path className="al-sky-tone" d="M760 92h64v34a32 8 0 0 1-64 0Z" />
      <path d="M760 92h64v34a32 8 0 0 1-64 0ZM760 92a32 9 0 0 1 64 0M792 83v-8" />
      <path d={`M770 132L762 ${GROUND}M814 132L822 ${GROUND}M786 134L784 ${GROUND}M798 134L800 ${GROUND}M766 170H818M764 200H820M766 170L818 200M818 170L766 200`} opacity=".85" />

      {/* Fire station */}
      <path className="al-sky-tone" d={`M852 150H992V${GROUND}H852Z`} />
      <path d={`M846 150L922 124L998 150M852 150V${GROUND}M992 150V${GROUND}`} />
      {[0, 1, 2].map((i) => <path key={i} d={`M${866 + i * 42} ${GROUND}V${188}a14 14 0 0 1 28 0V${GROUND}`} />)}
      {[0, 1, 2].map((i) => <path key={`l${i}`} d={`M${866 + i * 42} 202H${894 + i * 42}M${866 + i * 42} 214H${894 + i * 42}`} opacity=".45" />)}
      <path d="M1004 230V112M1004 112h20l-5 6 5 6h-20" className="al-sky-flag" />

      {/* Park */}
      {[[1040, 180, 22], [1078, 192, 16], [1104, 176, 24]].map(([x, y, r], i) => (
        <g key={i} className="al-sky-tree" style={{ animationDelay: `${i * 0.8}s` }}>
          <circle cx={x} cy={y} r={r} className="al-sky-tone" />
          <circle cx={x} cy={y} r={r} />
          <path d={`M${x} ${y + r}V${GROUND}M${x} ${y + 6}l-7 -7M${x} ${y + 10}l8 -8`} />
        </g>
      ))}
      <path d="M1012 230v-24m-6 0h12M1132 230v-24m-6 0h12" opacity=".7" />
      <circle cx="1012" cy="203" r="2.2" className="al-sky-lamp" stroke="none" />
      <circle cx="1132" cy="203" r="2.2" className="al-sky-lamp" stroke="none" style={{ animationDelay: "1.2s" }} />

      {/* Wind turbine */}
      <path d={`M1166 ${GROUND}L1170 96h4l4 ${GROUND - 96}`} />
      <g className="al-sky-rotor" style={{ transformOrigin: "1172px 94px" }}>
        <path d="M1172 94l3-46-6 0Z M1172 94l38 25 3-5Z M1172 94l-41 21 3 5Z" className="al-sky-tone" />
        <path d="M1172 94l3-46-6 0ZM1172 94l38 25 3-5ZM1172 94l-41 21 3 5Z" />
      </g>
      <circle cx="1172" cy="94" r="3.4" className="al-sky-fill" stroke="none" />

      {/* Asset register tags */}
      {tags && (
        <>
          <Tag x={146} y={58} label="AST-2005-001" ax={130} ay={112} />
          <Tag x={470} y={86} label="AST-2024-002" ax={530} ay={185} delay={0.6} />
          <Tag x={812} y={44} label="AST-2013-002" ax={800} ay={90} delay={1.2} />
          <Tag x={1036} y={118} label="AST-2020-005" ax={1078} ay={170} delay={1.8} />
        </>
      )}
    </svg>
  );
}

/** Faint blueprint grid used behind hero areas. */
export function BlueprintGrid({ className }: { className?: string }) {
  return <div aria-hidden className={cn("al-blueprint pointer-events-none absolute inset-0", className)} />;
}
