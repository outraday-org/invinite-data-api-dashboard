/**
 * Pure, zero-HTML Markdown parser for untrusted SEC filing notes and diffs (backend tasks/2-raw-xbrl-facts-and-notes
 * task 11). Produces a typed AST rendered strictly as React elements — never `dangerouslySetInnerHTML`.
 *
 * Security invariants:
 * - Raw HTML tags (and the contents of `<script>`, `<style>`, `<iframe>`, `<object>`, `<svg>`) are stripped.
 * - Remote/inline images (`![alt](url)`) never produce `<img>` elements; only plain alt text survives.
 * - Links (`[label](url)`) allow only `http:` and `https:` URLs; `javascript:`, `data:`, `vbscript:`, protocol-relative
 *   and relative URLs degrade to plain text.
 */

export type TableAlign = "center" | "left" | "right";

export type InlineNode
    = | { href: string; label: string; type: "link" }
        | { text: string; type: "bold" }
        | { text: string; type: "code" }
        | { text: string; type: "italic" }
        | { text: string; type: "text" };

export type MarkdownBlock
    = | { alignments: Array<TableAlign>; headers: Array<Array<InlineNode>>; rows: Array<Array<Array<InlineNode>>>; type: "table" }
        | { items: Array<Array<InlineNode>>; ordered: boolean; type: "list" }
        | { level: number; nodes: Array<InlineNode>; type: "heading" }
        | { lines: Array<Array<InlineNode>>; type: "paragraph" }
        | { type: "rule" };

const DANGEROUS_BLOCK_RE = /<(script|style|iframe|object|embed|svg)\b[^>]*>[\s\S]*?<\/\1\s*>/giu;

const HTML_COMMENT_RE = /<!--[\s\S]*?-->/gu;

const HTML_TAG_RE = /<\/?[a-zA-Z!][^>\n]*>/gu;

/** Strip raw HTML tags and dangerous element bodies from untrusted filing text. */
export function stripRawHtml(input: string): string {
    return input
        .replace(DANGEROUS_BLOCK_RE, "")
        .replace(HTML_COMMENT_RE, "")
        .replace(HTML_TAG_RE, "");
}

/** Allow only explicit `http:` / `https:` URLs; reject `javascript:`, `data:`, `vbscript:`, relative, or control chars. */
export function safeLinkHref(rawUrl: string): null | string {
    const trimmed = rawUrl.trim();

    if (!trimmed || trimmed.startsWith("//")) return null;

    for (let i = 0; i < trimmed.length; i += 1) {
        const code = trimmed.charCodeAt(i);

        if (code <= 0x1F || code === 0x7F) return null;
    }

    try {
        const parsed = new URL(trimmed);

        if (parsed.protocol !== "https:" && parsed.protocol !== "http:") return null;

        return parsed.href;
    }
    catch {
        return null;
    }
}

const INLINE_TOKEN_RE = /!\[([^\]]*)\]\(((?:[^()\s]+|\([^()\s]*\))*(?:\s+"[^"]*")?)\)|\[([^\]]+)\]\(((?:[^()\s]+|\([^()\s]*\))+(?:\s+"[^"]*")?)\)|`([^`]+)`|\*\*([^*]+)\*\*|\*([^*\n]+)\*/gu;

/** Parse inline Markdown tokens (links, bold, italic, inline code) while neutralizing images and unsafe URLs. */
export function parseInlineMarkdown(raw: string): Array<InlineNode> {
    const clean = stripRawHtml(raw);

    const nodes: Array<InlineNode> = [];

    let cursor = 0;

    INLINE_TOKEN_RE.lastIndex = 0;

    let match = INLINE_TOKEN_RE.exec(clean);

    while (match !== null) {
        if (match.index > cursor) {
            nodes.push({ text: clean.slice(cursor, match.index), type: "text" });
        }

        const full = match[0];

        const imgAlt = match[1] as string | undefined;

        const linkLabel = match[3] as string | undefined;

        const linkDest = match[4] as string | undefined;

        const codeText = match[5] as string | undefined;

        const boldText = match[6] as string | undefined;

        const italicText = match[7] as string | undefined;

        if (imgAlt !== undefined) {
            // Never render remote or inline images from filing text; preserve plain alt text only.
            if (imgAlt.trim()) nodes.push({ text: imgAlt.trim(), type: "text" });
        }
        else if (linkLabel !== undefined && linkDest !== undefined) {
            const rawUrl = linkDest.replace(/\s+"[^"]*"$/u, "");

            const href = safeLinkHref(rawUrl);

            if (href) {
                nodes.push({ href, label: linkLabel, type: "link" });
            }
            else {
                nodes.push({ text: linkLabel, type: "text" });
            }
        }
        else if (codeText !== undefined) {
            nodes.push({ text: codeText, type: "code" });
        }
        else if (boldText !== undefined) {
            nodes.push({ text: boldText, type: "bold" });
        }
        else if (italicText !== undefined) {
            nodes.push({ text: italicText, type: "italic" });
        }
        else {
            nodes.push({ text: full, type: "text" });
        }

        cursor = match.index + full.length;

        match = INLINE_TOKEN_RE.exec(clean);
    }

    if (cursor < clean.length) {
        nodes.push({ text: clean.slice(cursor), type: "text" });
    }

    return nodes.length > 0 ? nodes : [{ text: "", type: "text" }];
}

function splitTableCells(line: string): Array<string> {
    let trimmed = line.trim();

    if (trimmed.startsWith("|")) trimmed = trimmed.slice(1);

    if (trimmed.endsWith("|") && !trimmed.endsWith("\\|")) trimmed = trimmed.slice(0, -1);

    const cells: Array<string> = [];

    let current = "";

    for (let i = 0; i < trimmed.length; i += 1) {
        const ch = trimmed[i];

        if (ch === "\\" && trimmed[i + 1] === "|") {
            current += "|";

            i += 1;
        }
        else if (ch === "|") {
            cells.push(current.trim());

            current = "";
        }
        else {
            current += ch;
        }
    }

    cells.push(current.trim());

    return cells;
}

const SEPARATOR_CELL_RE = /^:?-{3,}:?$/u;

function parseTableSeparator(line: string): Array<TableAlign> | null {
    if (!line.includes("|")) return null;

    const cells = splitTableCells(line);

    if (cells.length === 0 || !cells.every(cell => SEPARATOR_CELL_RE.test(cell))) return null;

    return cells.map((cell) => {
        const left = cell.startsWith(":");

        const right = cell.endsWith(":");

        if (left && right) return "center";

        return right ? "right" : "left";
    });
}

function looksLikeTableRow(line: string): boolean {
    const trimmed = line.trim();

    return trimmed.length > 0 && trimmed.includes("|");
}

const HEADING_RE = /^(#{1,6})\s+(.+)$/u;

const RULE_RE = /^(?:-{3,}|\*{3,}|_{3,})$/u;

const UNORDERED_ITEM_RE = /^[-*+]\s+(.+)$/u;

const ORDERED_ITEM_RE = /^\d+\.\s+(.+)$/u;

/** Parse untrusted filing Markdown into safe block/inline AST nodes (supporting GFM pipe tables). */
export function parseSafeMarkdown(raw: string): Array<MarkdownBlock> {
    const sanitized = stripRawHtml(raw).replace(/\r\n?/gu, "\n");

    const lines = sanitized.split("\n");

    const blocks: Array<MarkdownBlock> = [];

    let index = 0;

    while (index < lines.length) {
        const line = lines[index];

        const trimmed = line.trim();

        if (!trimmed) {
            index += 1;

            continue;
        }

        // GFM pipe table: header line followed by separator line (`| --- | ---: |`).
        if (index + 1 < lines.length && looksLikeTableRow(line)) {
            const alignments = parseTableSeparator(lines[index + 1]);

            if (alignments) {
                const rawHeaders = splitTableCells(line);

                const colCount = Math.max(rawHeaders.length, alignments.length);

                const normalizedAlignments: Array<TableAlign> = Array.from({ length: colCount }, (_, col) => alignments[col] ?? "left");

                const headers = Array.from({ length: colCount }, (_, col) => parseInlineMarkdown(rawHeaders[col] ?? ""));

                const rows: Array<Array<Array<InlineNode>>> = [];

                index += 2;

                while (index < lines.length && looksLikeTableRow(lines[index]) && !parseTableSeparator(lines[index])) {
                    const cells = splitTableCells(lines[index]);

                    rows.push(Array.from({ length: colCount }, (_, col) => parseInlineMarkdown(cells[col] ?? "")));

                    index += 1;
                }

                blocks.push({ alignments: normalizedAlignments, headers, rows, type: "table" });

                continue;
            }
        }

        const heading = HEADING_RE.exec(trimmed);

        if (heading) {
            blocks.push({ level: heading[1].length, nodes: parseInlineMarkdown(heading[2]), type: "heading" });

            index += 1;

            continue;
        }

        if (RULE_RE.test(trimmed)) {
            blocks.push({ type: "rule" });

            index += 1;

            continue;
        }

        if (UNORDERED_ITEM_RE.test(trimmed)) {
            const items: Array<Array<InlineNode>> = [];

            while (index < lines.length) {
                const match = UNORDERED_ITEM_RE.exec(lines[index].trim());

                if (!match) break;

                items.push(parseInlineMarkdown(match[1]));

                index += 1;
            }

            blocks.push({ items, ordered: false, type: "list" });

            continue;
        }

        if (ORDERED_ITEM_RE.test(trimmed)) {
            const items: Array<Array<InlineNode>> = [];

            while (index < lines.length) {
                const match = ORDERED_ITEM_RE.exec(lines[index].trim());

                if (!match) break;

                items.push(parseInlineMarkdown(match[1]));

                index += 1;
            }

            blocks.push({ items, ordered: true, type: "list" });

            continue;
        }

        // Paragraph: collect contiguous lines until blank line or block starter.
        const paragraphLines: Array<Array<InlineNode>> = [];

        while (index < lines.length) {
            const current = lines[index];

            const currentTrimmed = current.trim();

            if (!currentTrimmed) break;

            if (
                paragraphLines.length > 0
                && (HEADING_RE.test(currentTrimmed)
                    || RULE_RE.test(currentTrimmed)
                    || UNORDERED_ITEM_RE.test(currentTrimmed)
                    || ORDERED_ITEM_RE.test(currentTrimmed)
                    || (index + 1 < lines.length && looksLikeTableRow(current) && parseTableSeparator(lines[index + 1]) !== null))
            ) {
                break;
            }

            paragraphLines.push(parseInlineMarkdown(current));

            index += 1;
        }

        if (paragraphLines.length > 0) {
            blocks.push({ lines: paragraphLines, type: "paragraph" });
        }
    }

    return blocks;
}
