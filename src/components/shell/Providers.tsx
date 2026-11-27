"use client";
import type { ReactNode } from "react";
import { Tooltip } from "radix-ui";
import { MotionConfig } from "motion/react";
import { Toaster } from "sonner";
import { useTheme } from "@/lib/theme";

export function Providers({ children }: { children: ReactNode }) {
  const theme = useTheme();
  return (
    <MotionConfig reducedMotion="user" transition={{ type: "spring", stiffness: 380, damping: 34 }}>
      <Tooltip.Provider delayDuration={200} skipDelayDuration={100}>
        {children}
        <Toaster
          position="bottom-right"
          theme={theme}
          toastOptions={{
            classNames: {
              toast: "!bg-panel !border !border-line-2 !text-ink !rounded-xl !shadow-[var(--shadow-pop)]",
              description: "!text-ink-2",
            },
          }}
        />
      </Tooltip.Provider>
    </MotionConfig>
  );
}
