import * as React from "react";

import type { StatementType } from "@/lib/api/types";
import type { FlowLayout, LaidOutLink, LaidOutNode } from "@/lib/financials/flow/layout";
import type { FlowColorMode, FlowGraph, FlowNode, FlowNodeKind } from "@/lib/financials/flow/types";

import { TOOLTIP_CONTENT_STYLE } from "@/components/charts/chart-parts";
import { fitLabel, flowHeight, labelPlacement, layoutFlow } from "@/lib/financials/flow/layout";
import { formatMoney, formatMoneyCompact } from "@/lib/format";
import { useElementWidth } from "@/lib/use-element-width";

/**
 * Colour by role (theme tokens, so light and dark both work); text always wears the text inks. `gross` takes the violet
 * `--series-7` (the amber `--series-4` read as the orange of `outflow`, FU3629 7).
 */
export const FLOW_KIND_COLORS: Record<FlowNodeKind, string> = {
    gross: "var(--series-7)",
    loss: "var(--destructive)",
    outflow: "var(--series-2)",
    residual: "var(--muted-foreground)",
    segment: "var(--series-5)",
    source: "var(--series-1)",
    total: "var(--series-3)",
};

export const FLOW_KIND_LABELS: Record<FlowNodeKind, string> = {
    gross: "Subtotal before deductions",
    loss: "Loss / negative total",
    outflow: "Split into",
    residual: "Other (not itemized)",
    segment: "Segment input",
    source: "Flows into",
    total: "Total",
};

/**
 * `?flowColors=node`: the categorical palette, the theme's series tokens 1–7 (light and dark). `--series-8` is left out:
 * its red reads as the loss colour (`--destructive`).
 */
export const FLOW_NODE_PALETTE = [1, 2, 3, 4, 5, 6, 7].map(index => `var(--series-${index})`);

/** FNV-1a of a node key: the same key keeps its colour in every period. */
function keyHash(key: string): number {
    let hash = 0x811c9dc5;

    for (let index = 0; index < key.length; index += 1) {
        hash ^= key.charCodeAt(index);

        hash = Math.imul(hash, 0x01000193);
    }

    return hash >>> 0;
}

/** The palette slot a node's key hashes to (before any nudge). */
const baseSlot = (node: Pick<FlowNode, "id" | "key">) => keyHash(node.key ?? node.id) % FLOW_NODE_PALETTE.length;

/**
 * A node's colour by role, or its BASE colour in `node` mode (a palette colour stable per node key). In both modes
 * "Other (not itemized)" stays muted and a loss stays red (`--destructive`): those colours keep their meaning.
 * `flowNodeColors` gives the drawn colours of a whole graph (the base, nudged away from a linked node's).
 */
export function flowNodeColor(node: Pick<FlowNode, "id" | "key" | "kind">, mode: FlowColorMode): string {
    if (mode === "role" || node.kind === "residual" || node.kind === "loss") return FLOW_KIND_COLORS[node.kind];

    return FLOW_NODE_PALETTE[baseSlot(node)];
}

/**
 * The `node` mode colour of every node of a graph: its base slot (`flowNodeColor`), moved to the next free palette slot
 * when that is the colour of its parent or of a node a link joins it to that is coloured before it (a band between
 * two equal colours would read as one block). Nodes are coloured parent first (the chain of `parent`), then by key, so
 * the result depends only on the graph: the same graph always gets the same colours.
 */
export function flowNodeColors(graph: Pick<FlowGraph, "links" | "nodes">): Map<string, string> {
    const byId = new Map(graph.nodes.map(node => [node.id, node]));

    const depth = (node: FlowNode, seen = new Set<string>()): number => {
        const parent = node.parent ? byId.get(node.parent) : undefined;

        if (!parent || seen.has(node.id)) return 0;

        seen.add(node.id);

        return depth(parent, seen) + 1;
    };

    const neighbours = new Map<string, Set<string>>();

    const join = (a: string, b: string) => neighbours.set(a, (neighbours.get(a) ?? new Set<string>()).add(b));

    for (const link of graph.links) {
        join(link.source, link.target);

        join(link.target, link.source);
    }

    for (const node of graph.nodes) {
        if (node.parent) {
            join(node.id, node.parent);

            join(node.parent, node.id);
        }
    }

    const ordered = graph.nodes
        .map(node => ({ depth: depth(node), key: node.key ?? node.id, node }))
        .sort((a, b) => a.depth - b.depth || (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));

    const slots = new Map<string, number>();

    const colors = new Map<string, string>();

    for (const { node } of ordered) {
        if (node.kind === "residual" || node.kind === "loss") {
            colors.set(node.id, FLOW_KIND_COLORS[node.kind]);

            continue;
        }

        const taken = new Set([...neighbours.get(node.id) ?? []].flatMap(id => (slots.has(id) ? [slots.get(id)!] : [])));

        let slot = baseSlot(node);

        for (let step = 0; step < FLOW_NODE_PALETTE.length && taken.has(slot); step += 1) slot = (slot + 1) % FLOW_NODE_PALETTE.length;

        slots.set(node.id, slot);

        colors.set(node.id, FLOW_NODE_PALETTE[slot]);
    }

    return colors;
}

/** The text a screen reader reads for a node (its tooltip in one line). */
export function flowNodeLabel(node: Pick<FlowNode, "kind" | "label" | "value">, currency: string, share: null | string): string {
    return [`${node.label}: ${formatMoney(node.value, { currency, maximumFractionDigits: 0 })}`, FLOW_KIND_LABELS[node.kind], share].filter(Boolean).join(", ");
}

type Hover = null | { id: string; type: "link" | "node"; x: number; y: number };

/** The share line of a node's tooltip: its magnitude against the node it was drawn under (≤ 100 % only). */
function shareText(node: LaidOutNode, nodes: ReadonlyArray<LaidOutNode>): null | string {
    const parent = nodes.find(candidate => candidate.id === node.parent);

    if (!parent || parent.value === 0) return null;

    const share = Math.abs(node.value) / Math.abs(parent.value);

    // A hub drawn under the total it feeds (gross margin under operating income) is larger than it: no share.
    if (share > 1) return null;

    return `${(share * 100).toLocaleString("en-US", { maximumFractionDigits: 1 })} % of ${parent.label}`;
}

function TooltipBody({ currency, hover, layout }: { currency: string; hover: NonNullable<Hover>; layout: FlowLayout }) {
    if (hover.type === "node") {
        const node = layout.nodes.find(candidate => candidate.id === hover.id);

        if (!node) return null;

        const share = shareText(node, layout.nodes);

        return (
            <>
                <div className="font-medium">{node.label}</div>
                <div className="tabular-nums">{formatMoney(node.value, { currency, maximumFractionDigits: 0 })}</div>
                <div className="text-muted-foreground">{FLOW_KIND_LABELS[node.kind]}</div>
                {share && <div className="text-muted-foreground">{share}</div>}
            </>
        );
    }

    const link = layout.links.at(Number(hover.id));

    if (!link) return null;

    return (
        <>
            <div className="font-medium">
                {link.source.label}
                {" → "}
                {link.target.label}
            </div>
            <div className="tabular-nums">{formatMoney(link.value, { currency, maximumFractionDigits: 0 })}</div>
        </>
    );
}

/** Whether a link touches the hovered node or is the hovered link. */
const isLit = (hover: Hover, link: LaidOutLink, index: number) =>
    hover !== null && (hover.type === "link" ? Number(hover.id) === index : link.source.id === hover.id || link.target.id === hover.id);

/**
 * The SVG Sankey of one statement period (`d3-sankey`, `layout.ts`) at 35 % link opacity, labels left of the first
 * column and right of the others ("Label  $123.4B", the exact value in the tooltip). `colors`: `role` (default) =
 * nodes by role, links in their source node's colour, a legend; `node` = one palette colour per node (stable per key),
 * links a gradient from source to target colour, no legend. Hovering a node lights its links; every node is focusable
 * (Tab) with its tooltip as `aria-label`, focus shows the tooltip, Escape closes it. Fills the frame's width (at least
 * 720 px: narrower frames scroll the diagram sideways inside themselves); `svgRef` is the element "Save as PNG" draws.
 */
export function FlowDiagram({ colors = "role", currency, graph, statement, svgRef, title }: {
    colors?: FlowColorMode;
    currency: string;
    graph: FlowGraph;
    statement?: StatementType;
    svgRef?: React.Ref<SVGSVGElement>;
    title: string;
}) {
    const [frameRef, width] = useElementWidth<HTMLDivElement>();

    const [hover, setHover] = React.useState<Hover>(null);

    const titleId = React.useId();

    // `url(#…)` needs a plain id (React's carries colons).
    const gradientId = `flow-gradient-${React.useId().replace(/[^\w-]/gu, "")}`;

    const scrollRef = React.useRef<HTMLDivElement>(null);

    const open = hover !== null;

    // Escape closes the tooltip, however it was opened (WCAG 1.4.13): never one meant for an open dialog, menu or
    // popover (handled there, or pressed inside one), and never by blocking it.
    React.useEffect(() => {
        if (!open) return;

        const close = (event: KeyboardEvent) => {
            if (event.key !== "Escape" || event.defaultPrevented) return;

            const target = event.target instanceof Element ? event.target : null;

            if (target?.closest("[role=dialog], [role=alertdialog], [role=menu], [role=listbox], [data-radix-popper-content-wrapper]")) return;

            if (document.querySelector("[role=dialog][data-state=open], [role=alertdialog][data-state=open]")) return;

            setHover(null);
        };

        document.addEventListener("keydown", close);

        return () => document.removeEventListener("keydown", close);
    }, [open]);

    const nodeColors = React.useMemo(() => (colors === "node" ? flowNodeColors(graph) : new Map<string, string>()), [colors, graph]);

    const height = React.useMemo(() => flowHeight(graph), [graph]);

    const layout = React.useMemo(() => layoutFlow(graph, width, height, statement), [graph, width, height, statement]);

    const kinds = React.useMemo(() => [...new Set(graph.nodes.map(node => node.kind))], [graph]);

    const at = (event: React.MouseEvent, type: "link" | "node", id: string) => {
        const box = event.currentTarget.closest("[data-flow-frame]")?.getBoundingClientRect();

        setHover({ id, type, x: event.clientX - (box?.left ?? 0), y: event.clientY - (box?.top ?? 0) });
    };

    // A focused node's tooltip sits beside it (the frame's coordinates: the diagram may be scrolled sideways).
    const focusAt = (node: LaidOutNode) => setHover({ id: node.id, type: "node", x: node.x1 - (scrollRef.current?.scrollLeft ?? 0), y: node.y0 });

    return (
        <figure aria-label={title} className="space-y-3">
            {/* Per node, colour carries no meaning: no legend. */}
            {colors === "role" && (
                <ul aria-label="Legend" className="text-muted-foreground flex flex-wrap gap-x-4 gap-y-1 text-xs">
                    {kinds.map(kind => (
                        <li className="flex items-center gap-1.5" key={kind}>
                            <span aria-hidden="true" className="inline-block size-2.5 rounded-sm" style={{ background: FLOW_KIND_COLORS[kind] }} />
                            {FLOW_KIND_LABELS[kind]}
                        </li>
                    ))}
                </ul>
            )}
            <div className="relative" data-flow-frame="" ref={frameRef}>
                <div className="overflow-x-auto" ref={scrollRef}>
                    {layout
                        ? (
                                <svg
                                    aria-labelledby={titleId}
                                    className="block"
                                    height={layout.height}
                                    onMouseLeave={() => setHover(null)}
                                    ref={svgRef}
                                    role="group"
                                    viewBox={`0 0 ${layout.width} ${layout.height}`}
                                    width={layout.width}
                                >
                                    <title id={titleId}>{title}</title>
                                    {colors === "node" && (
                                        <defs>
                                            {layout.links.map((link, index) => (
                                                <linearGradient
                                                    gradientUnits="userSpaceOnUse"
                                                    id={`${gradientId}-${index}`}
                                                    // The link's identity is its endpoints; the index keeps two links between one pair apart.
                                                    key={`${link.source.id}→${link.target.id}:${index}`}
                                                    x1={link.source.x1}
                                                    x2={link.target.x0}
                                                    y1={0}
                                                    y2={0}
                                                >
                                                    <stop offset="0%" stopColor={nodeColors.get(link.source.id) ?? flowNodeColor(link.source, "node")} />
                                                    <stop offset="100%" stopColor={nodeColors.get(link.target.id) ?? flowNodeColor(link.target, "node")} />
                                                </linearGradient>
                                            ))}
                                        </defs>
                                    )}
                                    <g fill="none">
                                        {layout.links.map((link, index) => (
                                            <path
                                                d={link.path}
                                                // The link's identity is its endpoints; the index keeps two links between one pair apart.
                                                key={`${link.source.id}→${link.target.id}:${index}`}
                                                onMouseMove={event => at(event, "link", String(index))}
                                                stroke={colors === "node" ? `url(#${gradientId}-${index})` : FLOW_KIND_COLORS[link.source.kind]}
                                                strokeOpacity={hover === null ? 0.35 : isLit(hover, link, index) ? 0.6 : 0.12}
                                                strokeWidth={link.width}
                                            />
                                        ))}
                                    </g>
                                    <g>
                                        {layout.nodes.map((node) => {
                                            const place = labelPlacement(node, layout);

                                            const amount = formatMoneyCompact(node.kind === "residual" || node.kind === "gross" ? Math.abs(node.value) : node.value, currency);

                                            // A tall node between two columns has room for its value on a second line.
                                            const twoLines = place.anchor === "start" && place.x + place.maxWidth < layout.width - 20 && node.y1 - node.y0 >= 32;

                                            const text = twoLines ? { label: fitLabel(node.label, "", place.maxWidth).label, value: fitLabel(amount, "", place.maxWidth).label } : fitLabel(node.label, amount, place.maxWidth);

                                            const middle = (node.y0 + node.y1) / 2;

                                            return (
                                                <g
                                                    aria-label={flowNodeLabel(node, currency, shareText(node, layout.nodes))}
                                                    key={node.id}
                                                    onBlur={() => setHover(null)}
                                                    onFocus={() => focusAt(node)}
                                                    onMouseMove={event => at(event, "node", node.id)}
                                                    role="img"
                                                    tabIndex={0}
                                                >
                                                    <rect
                                                        data-kind={node.kind}
                                                        fill={colors === "node" ? nodeColors.get(node.id) ?? flowNodeColor(node, "node") : FLOW_KIND_COLORS[node.kind]}
                                                        height={Math.max(1, node.y1 - node.y0)}
                                                        rx={2}
                                                        width={node.x1 - node.x0}
                                                        x={node.x0}
                                                        y={node.y0}
                                                    />
                                                    <text
                                                        className="fill-foreground"
                                                        dominantBaseline="middle"
                                                        fontSize={12}
                                                        paintOrder="stroke"
                                                        stroke="var(--background)"
                                                        strokeLinejoin="round"
                                                        strokeWidth={3}
                                                        textAnchor={place.anchor}
                                                        x={place.x}
                                                        y={twoLines ? middle - 8 : middle}
                                                    >
                                                        {text.label}
                                                        {text.value && (twoLines
                                                            ? <tspan className="fill-muted-foreground" dy={16} x={place.x}>{text.value}</tspan>
                                                            : <tspan className="fill-muted-foreground" dx={6}>{text.value}</tspan>)}
                                                    </text>
                                                </g>
                                            );
                                        })}
                                    </g>
                                </svg>
                            )
                        : <div style={{ height }} />}
                </div>
                {hover && layout && (
                    <div
                        className="pointer-events-none absolute z-10 max-w-72 space-y-0.5 px-2.5 py-1.5 text-xs shadow-sm"
                        role="tooltip"
                        style={{ ...TOOLTIP_CONTENT_STYLE, left: Math.min(hover.x + 12, Math.max(0, width - 280)), top: hover.y + 12 }}
                    >
                        <TooltipBody currency={currency} hover={hover} layout={layout} />
                    </div>
                )}
            </div>
            <details className="text-xs">
                <summary className="text-muted-foreground cursor-pointer">Flows as a table</summary>
                <table className="mt-2 w-full max-w-2xl">
                    <thead>
                        <tr className="text-muted-foreground text-left">
                            <th className="py-1 pr-3 font-normal">From</th>
                            <th className="py-1 pr-3 font-normal">To</th>
                            <th className="py-1 text-right font-normal">Amount</th>
                        </tr>
                    </thead>
                    <tbody>
                        {graph.links.map((link, index) => {
                            const label = (id: string) => graph.nodes.find(node => node.id === id)?.label ?? id;

                            return (
                                <tr key={`${link.source}→${link.target}:${index}`}>
                                    <td className="py-0.5 pr-3">{label(link.source)}</td>
                                    <td className="py-0.5 pr-3">{label(link.target)}</td>
                                    <td className="py-0.5 text-right tabular-nums">{formatMoney(link.value, { currency, maximumFractionDigits: 0 })}</td>
                                </tr>
                            );
                        })}
                    </tbody>
                </table>
            </details>
        </figure>
    );
}
