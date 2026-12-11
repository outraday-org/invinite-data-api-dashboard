import * as React from "react";

import type { FlowLayout, LaidOutLink, LaidOutNode } from "@/lib/financials/flow/layout";
import type { FlowGraph, FlowNodeKind } from "@/lib/financials/flow/types";

import { TOOLTIP_CONTENT_STYLE } from "@/components/charts/chart-parts";
import { fitLabel, flowHeight, labelPlacement, layoutFlow } from "@/lib/financials/flow/layout";
import { formatMoney, formatMoneyCompact } from "@/lib/format";
import { useElementWidth } from "@/lib/use-element-width";

/** Colour by role (theme tokens, so light and dark both work); text always wears the text inks. */
export const FLOW_KIND_COLORS: Record<FlowNodeKind, string> = {
    gross: "var(--series-4)",
    loss: "var(--destructive)",
    outflow: "var(--series-2)",
    residual: "var(--muted-foreground)",
    segment: "var(--series-5)",
    source: "var(--series-1)",
    total: "var(--series-3)",
};

export const FLOW_KIND_LABELS: Record<FlowNodeKind, string> = {
    gross: "Subtotal before deductions",
    loss: "Loss / decrease",
    outflow: "Split into",
    residual: "Other (not itemized)",
    segment: "Segment input",
    source: "Flows into",
    total: "Total",
};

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
 * The SVG Sankey of one statement period (`d3-sankey`, `layout.ts`): links coloured by their source node at 35 %,
 * nodes by role, labels left of the first column and right of the others ("Label  $123.4B", the exact value in the
 * tooltip). Hovering a node lights its links. Fills the frame's width (at least 720 px: narrower frames scroll the
 * diagram sideways inside themselves); `svgRef` is the element "Save as PNG" draws.
 */
export function FlowDiagram({ currency, graph, svgRef, title }: {
    currency: string;
    graph: FlowGraph;
    svgRef?: React.Ref<SVGSVGElement>;
    title: string;
}) {
    const [frameRef, width] = useElementWidth<HTMLDivElement>();

    const [hover, setHover] = React.useState<Hover>(null);

    const titleId = React.useId();

    const height = React.useMemo(() => flowHeight(graph), [graph]);

    const layout = React.useMemo(() => layoutFlow(graph, width, height), [graph, width, height]);

    const kinds = React.useMemo(() => [...new Set(graph.nodes.map(node => node.kind))], [graph]);

    const at = (event: React.MouseEvent, type: "link" | "node", id: string) => {
        const box = event.currentTarget.closest("[data-flow-frame]")?.getBoundingClientRect();

        setHover({ id, type, x: event.clientX - (box?.left ?? 0), y: event.clientY - (box?.top ?? 0) });
    };

    return (
        <figure aria-label={title} className="space-y-3">
            <ul aria-label="Legend" className="text-muted-foreground flex flex-wrap gap-x-4 gap-y-1 text-xs">
                {kinds.map(kind => (
                    <li className="flex items-center gap-1.5" key={kind}>
                        <span aria-hidden="true" className="inline-block size-2.5 rounded-sm" style={{ background: FLOW_KIND_COLORS[kind] }} />
                        {FLOW_KIND_LABELS[kind]}
                    </li>
                ))}
            </ul>
            <div className="relative" data-flow-frame="" ref={frameRef}>
                <div className="overflow-x-auto">
                    {layout
                        ? (
                                <svg
                                    aria-labelledby={titleId}
                                    className="block"
                                    height={layout.height}
                                    onMouseLeave={() => setHover(null)}
                                    ref={svgRef}
                                    role="img"
                                    viewBox={`0 0 ${layout.width} ${layout.height}`}
                                    width={layout.width}
                                >
                                    <title id={titleId}>{title}</title>
                                    <g fill="none">
                                        {layout.links.map((link, index) => (
                                            <path
                                                d={link.path}
                                                // The link's identity is its endpoints; the index keeps two links between one pair apart.
                                                key={`${link.source.id}→${link.target.id}:${index}`}
                                                onMouseMove={event => at(event, "link", String(index))}
                                                stroke={FLOW_KIND_COLORS[link.source.kind]}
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
                                                <g key={node.id} onMouseMove={event => at(event, "node", node.id)}>
                                                    <rect
                                                        data-kind={node.kind}
                                                        fill={FLOW_KIND_COLORS[node.kind]}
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
