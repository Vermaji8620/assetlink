"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { animate, motion, MotionConfig, useInView, useReducedMotion } from "motion/react";

export const EASE = [0.22, 1, 0.36, 1] as const;

export function useReduceAppMotion() {
  const system = useReducedMotion();
  const [app, setApp] = useState(false);
  useEffect(() => {
    const root = document.documentElement;
    const sync = () => setApp(root.classList.contains("reduce-motion"));
    sync();
    const observer = new MutationObserver(sync);
    observer.observe(root, { attributes: true, attributeFilter: ["class"] });
    return () => observer.disconnect();
  }, []);
  return Boolean(system || app);
}

/** Global motion defaults; honors the OS "reduce motion" preference. */
export function MotionProvider({ children }: { children: ReactNode }) {
  return <MotionConfig reducedMotion="user" transition={{ duration: 0.35, ease: EASE }}>{children}</MotionConfig>;
}

/** Fade-and-rise used for each route change inside the app shell. */
export function PageTransition({ id, children }: { id: string; children: ReactNode }) {
  return (
    <motion.div key={id} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.4, ease: EASE }}>
      {children}
    </motion.div>
  );
}

/** Container that staggers its <Reveal> children as they enter the viewport. */
export function Stagger({ children, className, delay = 0, gap = 0.06, as = "div", label }: { children: ReactNode; className?: string; delay?: number; gap?: number; as?: "div" | "section" | "ul"; label?: string }) {
  const C = motion[as];
  return (
    <C className={className} aria-label={label} initial="hidden" whileInView="show" viewport={{ once: true, amount: 0.05 }}
      variants={{ hidden: {}, show: { transition: { staggerChildren: gap, delayChildren: delay } } }}>
      {children}
    </C>
  );
}
export function Reveal({ children, className, y = 14 }: { children: ReactNode; className?: string; y?: number }) {
  return (
    <motion.div className={className} variants={{ hidden: { opacity: 0, y }, show: { opacity: 1, y: 0, transition: { duration: 0.5, ease: EASE } } }}>
      {children}
    </motion.div>
  );
}

/** Counts up to `value` when first visible, then tweens smoothly on later changes. */
export function AnimatedNumber({ value, format, duration = 1.1 }: { value: number; format: (n: number) => string; duration?: number }) {
  const ref = useRef<HTMLSpanElement>(null);
  const inView = useInView(ref, { once: true });
  const reduce = useReduceAppMotion();
  const from = useRef(0);
  const [display, setDisplay] = useState(() => format(reduce ? value : 0));
  useEffect(() => {
    if (reduce) { setDisplay(format(value)); from.current = value; return; }
    if (!inView) return;
    const controls = animate(from.current, value, {
      duration, ease: EASE, onUpdate: (n) => { from.current = n; setDisplay(format(n)); },
    });
    return () => controls.stop();
  }, [value, inView, reduce, duration]); // eslint-disable-line react-hooks/exhaustive-deps
  return <span ref={ref} className="tabular">{display}</span>;
}

export { motion, AnimatePresence, LayoutGroup } from "motion/react";
