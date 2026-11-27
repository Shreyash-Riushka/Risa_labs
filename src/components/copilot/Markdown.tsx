"use client";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { RefChip } from "@/components/domain/RefChip";

const ID = String.raw`(?:D\d{2}|INV-D\d{2}-[0-9A-Z]+|TK\d{3}|RC\d{3}[A-Z]?|AC\d{3}|B[1-5]|OW|OC|G[1-4])`;
/** "[D09]" or a bracketed list "[D03, D04]" — never an existing markdown link "[x](…)". */
const REF = new RegExp(String.raw`\[(${ID}(?:\s*[,;]\s*${ID})*)\](?!\()`, "g");
const WORKBOOK = /\[2025 workbook\](?!\()/gi;

/** Markdown with record IDs like [D09] turned into clickable chips. */
export function Markdown({ text }: { text: string }) {
  const src = text
    .replace(REF, (_m, ids: string) => ids.split(/\s*[,;]\s*/).map((id) => `[${id}](ref:${id})`).join(" "))
    .replace(WORKBOOK, "[2025 workbook](ref:WB2025)");
  return (
    <div className="md">
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        urlTransform={(url) => url}
        components={{
          a: ({ href, children }) => {
            if (href?.startsWith("ref:")) {
              const id = href.slice(4);
              return <RefChip id={id} label={id === "WB2025" ? "2025 workbook" : undefined} className="mx-0.5 align-[1px]" />;
            }
            return (
              <a href={href} target="_blank" rel="noreferrer">
                {children}
              </a>
            );
          },
        }}
      >
        {src}
      </ReactMarkdown>
    </div>
  );
}
