"use client";

import type { ReactNode } from "react";
import { AppProvider } from "@/context/AppStore";
import { ThemeProvider } from "@/context/Theme";
import { ToastProvider } from "@/components/feedback";
import { MotionProvider } from "@/components/motion";

export function Providers({ children }: { children: ReactNode }) {
  return (
    <ThemeProvider>
      <MotionProvider>
        <ToastProvider>
          <AppProvider>{children}</AppProvider>
        </ToastProvider>
      </MotionProvider>
    </ThemeProvider>
  );
}
