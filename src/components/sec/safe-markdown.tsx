import * as React from "react";

import type { InlineNode, TableAlign } from "@/lib/sec/safe-markdown";

import { Button } from "@/components/ui/button";
import { parseSafeMarkdown } from "@/lib/sec/safe-markdown";
import { cn } from "@/lib/utils";

const ALIGN_CLASS: Record<TableAlign, string> = {
    center: "text-center",
    left: "text-left",
    right: "text-right",
};

function InlineNodes({ nodes }: { nodes: ReadonlyArray<InlineNode> }) {
    return (
        <>
            {nodes.map((node, index) => {
                switch (node.type) {
                    case "bold":
                        return <strong className="font-semibold" key={index}>{node.text}</strong>;
                    case "code":
                        return <code className="bg-muted rounded px-1 py-0.5 font-mono text-xs" key={index}>{node.text}</code>;
                    case "italic":
                        return <em key={index}>{node.text}</em>;
                    case "link":
                        return (
                            <a
                                className="text-primary underline-offset-4 hover:underline"
                                href={node.href}
                                key={index}
                                rel="noopener noreferrer"
                                target="_blank"
                            >
                                {node.label}
                            </a>
                        );
                    case "text":
                        return <React.Fragment key={index}>{node.text}</React.Fragment>;
                }
            })}
        </>
    );
}

/**
 * Safe Markdown renderer for untrusted SEC filing text blocks and note diffs: renders paragraphs, headings, lists, and
 * GFM pipe tables as React elements (never `dangerouslySetInnerHTML`, no raw HTML, no remote images, no unsafe links).
 * Optional `previewChars` collapses long notes behind a "Show all" / "Show less" button.
 */
export function SafeMarkdown({
    className,
    previewChars,
    text,
}: {
    className?: string;
    previewChars?: number;
    text: string;
}) {
    const [expanded, setExpanded] = React.useState(false);

    const isLong = previewChars !== undefined && text.length > previewChars;

    const displayedText = isLong && !expanded ? `${text.slice(0, previewChars)}…` : text;

    const blocks = parseSafeMarkdown(displayedText);

    return (
        <div className={cn("flex min-w-0 flex-col gap-2 text-sm leading-relaxed", className)}>
            {blocks.map((block, blockIndex) => {
                switch (block.type) {
                    case "heading":
                        return (
                            <div
                                className={cn("font-semibold tracking-tight", block.level <= 2 ? "text-sm" : "text-xs")}
                                key={blockIndex}
                            >
                                <InlineNodes nodes={block.nodes} />
                            </div>
                        );
                    case "list": {
                        const ListTag = block.ordered ? "ol" : "ul";

                        return (
                            <ListTag
                                className={cn("flex flex-col gap-1 pl-5", block.ordered ? "list-decimal" : "list-disc")}
                                key={blockIndex}
                            >
                                {block.items.map((item, itemIndex) => (
                                    <li key={itemIndex}>
                                        <InlineNodes nodes={item} />
                                    </li>
                                ))}
                            </ListTag>
                        );
                    }
                    case "paragraph":
                        return (
                            <p className="break-words" key={blockIndex}>
                                {block.lines.map((line, lineIndex) => (
                                    <React.Fragment key={lineIndex}>
                                        {lineIndex > 0 && <br />}
                                        <InlineNodes nodes={line} />
                                    </React.Fragment>
                                ))}
                            </p>
                        );
                    case "rule":
                        return <hr className="border-border my-1" key={blockIndex} />;
                    case "table":
                        return (
                            <div className="border-border max-w-full overflow-x-auto rounded-md border" key={blockIndex}>
                                <table className="w-full border-collapse text-xs tabular-nums">
                                    <thead className="bg-muted/50 text-muted-foreground border-b">
                                        <tr>
                                            {block.headers.map((header, colIndex) => (
                                                <th
                                                    className={cn("px-2.5 py-1.5 font-medium whitespace-nowrap", ALIGN_CLASS[block.alignments[colIndex] ?? "left"])}
                                                    key={colIndex}
                                                    scope="col"
                                                >
                                                    <InlineNodes nodes={header} />
                                                </th>
                                            ))}
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {block.rows.map((row, rowIndex) => (
                                            <tr className="border-border border-b last:border-b-0" key={rowIndex}>
                                                {row.map((cell, colIndex) => (
                                                    <td
                                                        className={cn("px-2.5 py-1.5 align-top", ALIGN_CLASS[block.alignments[colIndex] ?? "left"])}
                                                        key={colIndex}
                                                    >
                                                        <InlineNodes nodes={cell} />
                                                    </td>
                                                ))}
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                        );
                }
            })}
            {isLong && (
                <div>
                    <Button
                        aria-expanded={expanded}
                        onClick={() => setExpanded(value => !value)}
                        size="xs"
                        type="button"
                        variant="ghost"
                    >
                        {expanded ? "Show less" : "Show all"}
                    </Button>
                </div>
            )}
        </div>
    );
}
