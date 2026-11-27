"use client";
import type { ReactNode } from "react";
import { Dialog as RD } from "radix-ui";
import { X } from "lucide-react";
import { cn } from "./primitives";

export function Modal({ open, onOpenChange, title, description, children, footer, width = 520 }: { open: boolean; onOpenChange: (v: boolean) => void; title: ReactNode; description?: ReactNode; children: ReactNode; footer?: ReactNode; width?: number }) {
  return (
    <RD.Root open={open} onOpenChange={onOpenChange}>
      <RD.Portal>
        <RD.Overlay className="fixed inset-0 z-[60] bg-black/60 backdrop-blur-[2px] data-[state=closed]:animate-overlay-out data-[state=open]:animate-overlay-in" />
        <RD.Content
          style={{ maxWidth: width }}
          className="card-raised fixed left-1/2 top-1/2 z-[61] flex max-h-[88vh] w-[calc(100vw-32px)] flex-col overflow-hidden data-[state=closed]:animate-dialog-out data-[state=open]:animate-dialog-in"
        >
          <div className="flex items-start justify-between gap-4 border-b border-line px-5 py-4">
            <div className="min-w-0">
              <RD.Title className="text-[15px] font-semibold tracking-tight text-ink">{title}</RD.Title>
              {description ? <RD.Description className="mt-1 text-[12.5px] text-ink-3">{description}</RD.Description> : <RD.Description className="sr-only">Dialog</RD.Description>}
            </div>
            <RD.Close className="focus-ring -mr-1 rounded-md p-1 text-ink-3 transition-colors hover:bg-hover hover:text-ink" aria-label="Close">
              <X className="size-4" />
            </RD.Close>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">{children}</div>
          {footer && <div className="flex items-center justify-end gap-2 border-t border-line bg-inset/60 px-5 py-3">{footer}</div>}
        </RD.Content>
      </RD.Portal>
    </RD.Root>
  );
}

export function Sheet({ open, onOpenChange, children, width = 560, label }: { open: boolean; onOpenChange: (v: boolean) => void; children: ReactNode; width?: number; label: string }) {
  return (
    <RD.Root open={open} onOpenChange={onOpenChange}>
      <RD.Portal>
        <RD.Overlay className="fixed inset-0 z-[50] bg-black/50 data-[state=closed]:animate-overlay-out data-[state=open]:animate-overlay-in" />
        <RD.Content
          style={{ width: `min(${width}px, 100vw)` }}
          className={cn("fixed inset-y-0 right-0 z-[51] flex flex-col border-l border-line-2 bg-panel shadow-[var(--shadow-pop)] data-[state=closed]:animate-sheet-out data-[state=open]:animate-sheet-in")}
        >
          <RD.Title className="sr-only">{label}</RD.Title>
          <RD.Description className="sr-only">{label}</RD.Description>
          {children}
        </RD.Content>
      </RD.Portal>
    </RD.Root>
  );
}

export const SheetClose = RD.Close;
