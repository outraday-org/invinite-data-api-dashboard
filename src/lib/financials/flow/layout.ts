/**
 * The `d3-sankey` layout of a Flow graph (pure: the diagram renders its output). `sankeyJustify` columns, except that
 * a node with outflows only (an offset flowing into a later total, a segment input) sits one column left of its
 * nearest target instead of in the first column, so a deduction such as a negative AOCI stays next to the equity it
 * reduces.
 */
import type { SankeyGraph, SankeyLink, SankeyNode } from "d3-sankey";

import { sankey, sankeyJustify, sankeyLinkHorizontal } from "d3-sankey";

import type { FlowGraph, FlowLink, FlowNode } from "./types";

import { BEFORE_DEDUCTIONS } from "./build-flow-graph";

/** `layer` = the column d3-sankey placed the node in (set by the library, missing from its types). */
export type LaidOutNode = Required<Pick<SankeyNode<FlowNode, FlowLink>, "depth" | "x0" | "x1" | "y0" | "y1">> & SankeyNode<FlowNode, FlowLink> & { layer?: number };

export type LaidOutLink = SankeyLink<FlowNode, FlowLink> & { path: string; source: LaidOutNode; target: LaidOutNode; width: number };

export type FlowLayout = { columns: number; height: number; links: Array<LaidOutLink>; nodes: Array<LaidOutNode>; width: number };

export const NODE_WIDTH = 14;

export const NODE_PADDING = 10;

/** The text room beside the first and the last column (labels sit outside them). */
export const LABEL_GUTTER = 210;

/** Below this width the diagram keeps this width and scrolls sideways inside its frame. */
export const MIN_DIAGRAM_WIDTH = 720;

export const MIN_DIAGRAM_HEIGHT = 560;

/** The least distance between two columns, so a middle column's label has ~21 characters of room (wider = scroll). */
export const MIN_COLUMN_SPACING = 150;

function alignFlow(node: SankeyNode<FlowNode, FlowLink>, columns: number): number {
    const targets = (node.sourceLinks ?? []).map(link => (link.target as SankeyNode<FlowNode, FlowLink>).depth ?? 0);

    if ((node.targetLinks ?? []).length === 0 && targets.length > 0) return Math.max(0, Math.min(...targets) - 1);

    return sankeyJustify(node, columns);
}

/** How tall the diagram must be for its fullest column (at least `MIN_DIAGRAM_HEIGHT`). */
export function flowHeight(graph: FlowGraph): number {
    const depth = new Map<string, number>();

    const incoming = new Map<string, Array<string>>();

    for (const link of graph.links) incoming.set(link.target, [...incoming.get(link.target) ?? [], link.source]);

    const depthOf = (id: string, seen: Set<string>): number => {
        if (depth.has(id)) return depth.get(id)!;

        if (seen.has(id)) return 0;

        seen.add(id);

        const value = Math.max(-1, ...(incoming.get(id) ?? []).map(source => depthOf(source, seen))) + 1;

        depth.set(id, value);

        return value;
    };

    const perColumn = new Map<number, number>();

    for (const node of graph.nodes) {
        const column = depthOf(node.id, new Set());

        perColumn.set(column, (perColumn.get(column) ?? 0) + 1);
    }

    return Math.max(MIN_DIAGRAM_HEIGHT, Math.max(0, ...perColumn.values()) * 30 + 40);
}

/** Lays the graph out in a `width` × `height` box (a deep copy: d3-sankey mutates its input). */
export function layoutFlow(graph: FlowGraph, width: number, height: number): FlowLayout | null {
    if (graph.nodes.length === 0 || graph.links.length === 0 || width <= 0) return null;

    const run = (box: number) => {
        const generator = sankey<FlowNode, FlowLink>()
            .nodeId(node => node.id)
            .nodeAlign(alignFlow)
            .nodeWidth(NODE_WIDTH)
            .nodePadding(NODE_PADDING)
            .extent([[LABEL_GUTTER, 8], [box - LABEL_GUTTER, height - 8]]);

        const input: SankeyGraph<FlowNode, FlowLink> = {
            links: graph.links.map(link => ({ ...link })),
            nodes: graph.nodes.map(node => ({ ...node })),
        };

        const { links, nodes } = generator(input);

        const laidNodes = nodes as Array<LaidOutNode>;

        return { columns: Math.max(0, ...laidNodes.map(node => node.layer ?? 0)) + 1, links, nodes: laidNodes };
    };

    const frame = Math.max(width, MIN_DIAGRAM_WIDTH);

    let laid = run(frame);

    // Too many columns for the frame: lay out again wider (the frame scrolls sideways) so middle labels stay readable.
    const needed = 2 * LABEL_GUTTER + NODE_WIDTH + (laid.columns - 1) * MIN_COLUMN_SPACING;

    const box = Math.max(frame, needed);

    if (box > frame) laid = run(box);

    const path = sankeyLinkHorizontal<FlowNode, FlowLink>();

    return {
        columns: laid.columns,
        height,
        links: laid.links.map(link => ({ ...link, path: path(link) ?? "", width: Math.max(1, link.width ?? 1) }) as LaidOutLink),
        nodes: laid.nodes,
        width: box,
    };
}

/** The average advance of a 12 px IBM Plex Sans character (labels are fitted by count, no text measuring). */
const CHARACTER_PX = 6.6;

/** Where a node's label goes: left of the first column, right of every other, and how wide it may be. */
export function labelPlacement(node: LaidOutNode, layout: FlowLayout): { anchor: "end" | "start"; maxWidth: number; x: number } {
    const columns = [...new Set(layout.nodes.map(entry => entry.x0))].sort((a, b) => a - b);

    if (node.x0 === columns[0]) return { anchor: "end", maxWidth: node.x0 - 10, x: node.x0 - 6 };

    const next = columns.find(x => x > node.x0);

    return { anchor: "start", maxWidth: (next ?? layout.width) - node.x1 - 10, x: node.x1 + 6 };
}

/**
 * "Label  $1.2B" cut to `maxWidth`: the label is shortened (…) before the value; where not even a short label fits
 * beside the value, the value is left out (the tooltip and the table keep every exact value).
 */
export function fitLabel(label: string, value: string, maxWidth: number): { label: string; value: null | string } {
    const characters = Math.floor(maxWidth / CHARACTER_PX);

    const cut = (text: string, room: number) => {
        if (text.length <= room) return text;

        // A synthetic hub keeps its suffix, so it never reads like the line it is drawn beside ("Equity, before …").
        const suffix = text.endsWith(BEFORE_DEDUCTIONS) && room - BEFORE_DEDUCTIONS.length >= 5 ? BEFORE_DEDUCTIONS : "";

        const head = text.slice(0, text.length - suffix.length);

        return `${head.slice(0, Math.max(1, room - suffix.length - 1))}…${suffix}`;
    };

    if (label.length + 1 + value.length <= characters) return { label, value };

    if (characters - value.length - 1 >= 8) return { label: cut(label, characters - value.length - 1), value };

    return { label: cut(label, Math.max(4, characters)), value: null };
}
