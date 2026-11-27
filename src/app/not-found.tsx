import Link from "next/link";

export default function NotFound() {
  return (
    <div className="flex min-h-[60vh] flex-col items-center justify-center text-center">
      <div className="num text-[44px] font-semibold tracking-[-0.04em] text-ink">404</div>
      <p className="mt-1 text-[13.5px] text-ink-3">This page doesn&apos;t exist in the Growth Center.</p>
      <Link href="/" className="focus-ring mt-4 inline-flex h-8 items-center rounded-lg border border-line-2 bg-panel px-3 text-[13px] font-medium text-ink hover:bg-panel-2">
        Back to the command center
      </Link>
    </div>
  );
}
