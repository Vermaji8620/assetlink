"use client";

import { Monitor, Moon, Sun } from "@/components/icons";
import { useTheme, type ThemeMode } from "@/context/Theme";
import { Dropdown, MenuItem } from "./index";
import { cn } from "@/utils/format";

const OPTIONS: { mode: ThemeMode; label: string; Icon: typeof Sun }[] = [
  { mode: "light", label: "Light", Icon: Sun },
  { mode: "dark", label: "Dark", Icon: Moon },
  { mode: "system", label: "System", Icon: Monitor },
];

/** Segmented Light / Dark / System control. */
export function ThemeSegmented({ className }: { className?: string }) {
  const { mode, setMode } = useTheme();
  return (
    <div role="radiogroup" aria-label="Color theme" className={cn("inline-flex rounded-full border border-line bg-canvas p-1", className)}>
      {OPTIONS.map(({ mode: m, label, Icon }) => (
        <button key={m} type="button" role="radio" aria-checked={mode === m} onClick={() => setMode(m)}
          className={cn("inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[13px] font-medium transition-colors",
            mode === m ? "bg-surface text-ink-900 shadow-card" : "text-ink-500 hover:text-ink-900")}>
          <Icon className="h-4 w-4" />{label}
        </button>
      ))}
    </div>
  );
}

/** Compact icon button with a menu, for headers. */
export function ThemeMenuButton() {
  const { mode, resolved, setMode } = useTheme();
  const Current = resolved === "dark" ? Moon : Sun;
  return (
    <Dropdown width="w-44" trigger={({ toggle, open }) => (
      <button onClick={toggle} aria-expanded={open} aria-haspopup="menu" aria-label={`Color theme: ${mode}`}
        className="grid h-9 w-9 place-items-center rounded-full text-ink-500 hover:bg-canvas hover:text-ink-900">
        <Current className="h-[18px] w-[18px]" />
      </button>
    )}>
      {(close) => (
        <>
          <div className="px-2.5 pt-1 pb-1.5 text-[12px] font-medium uppercase tracking-wide text-ink-400">Theme</div>
          {OPTIONS.map(({ mode: m, label, Icon }) => (
            <MenuItem key={m} icon={<Icon className="h-4 w-4" />} onClick={() => { setMode(m); close(); }}>
              <span className="flex-1">{label}</span>{mode === m && <span className="h-2 w-2 rounded-full bg-brand-500" aria-label="selected" />}
            </MenuItem>
          ))}
        </>
      )}
    </Dropdown>
  );
}
