import type { V2AsReportedPresentationNode } from "@/lib/api/types";

import { dimensionsText } from "@/lib/financials/statements";

import type { PresentationPeriod, TreeRow } from "./types";

import { asReportedNodeKey as keyOf } from "./utils";

type Node = V2AsReportedPresentationNode;

type Line = {
    cells: Map<number, Node>;
    node: Node;
};

/** A line and its optional member wrapper occupy the same place across versions. */
type Place = {
    children: Map<string, Place>;
    header?: Node;
    line?: Line;
    members: Map<string, Line>;
    order: Array<null | string>;
};

type Alignment = {
    memberLines: Map<string, Line>;
    repeatedKeys: ReadonlySet<string>;
    uniquePlaces: Map<string, Place>;
};

type SiblingStep
    = | { id: string; kind: "insert"; place: Place }
        | { kind: "anchor"; placeId: string };

const isGroup = (node: Node) => keyOf(node) === `${node.concept}#group`;

const nonBlank = (value?: null | string) => {
    const trimmed = value?.trim();

    return trimmed ? trimmed : null;
};

function findPlaceId(places: ReadonlyMap<string, Place>, target: Place, exactId?: string) {
    if (exactId !== undefined) return exactId;

    for (const [existingId, existingPlace] of places) {
        if (existingPlace === target) return existingId;
    }

    return undefined;
}

function insertAnchored(places: Map<string, Place>, steps: ReadonlyArray<SiblingStep>) {
    if (!steps.some(step => step.kind === "insert")) return;

    const entries = [...places.entries()];

    let lastAnchor: string | undefined;

    let i = 0;

    while (i < steps.length) {
        const step = steps[i];

        if (step.kind === "anchor") {
            lastAnchor = step.placeId;

            i += 1;

            continue;
        }

        const run: Array<[string, Place]> = [];

        while (i < steps.length) {
            const current = steps[i];

            if (current.kind !== "insert") break;

            run.push([current.id, current.place]);

            i += 1;
        }

        if (lastAnchor !== undefined) {
            const index = entries.findIndex(([key]) => key === lastAnchor);

            if (index >= 0) {
                entries.splice(index + 1, 0, ...run);

                continue;
            }
        }

        const nextAnchor = steps.slice(i).find((later): later is { kind: "anchor"; placeId: string } => later.kind === "anchor");

        if (nextAnchor) {
            const index = entries.findIndex(([key]) => key === nextAnchor.placeId);

            if (index >= 0) {
                entries.splice(index, 0, ...run);

                continue;
            }
        }

        entries.push(...run);
    }

    places.clear();

    for (const [key, place] of entries) places.set(key, place);
}

function partsOf(node: Node) {
    const group = isGroup(node);

    const key = group ? node.concept : keyOf(node);

    const line = group ? node.children?.find(child => keyOf(child) === key) : node;

    const children = (group && !line ? node.children : line?.children) ?? [];

    const members = (group ? node.children : line?.children)?.filter(child => child.dimensions?.length) ?? [];

    return { children: children.filter(child => !child.dimensions?.length), group, key, line, members };
}

function recordRepeatedKeys(nodes: ReadonlyArray<Node>, seen: Set<string>, repeated: Set<string>) {
    for (const node of nodes) {
        const { children, key } = partsOf(node);

        if (seen.has(key)) repeated.add(key);

        seen.add(key);

        recordRepeatedKeys(children, seen, repeated);
    }
}

function addPeriod(
    places: Map<string, Place>,
    nodes: ReadonlyArray<Node>,
    column: number,
    retainPlain: boolean,
    isBaseline: boolean,
    alignment: Alignment,
    exactPath = true,
    canAdd = true,
) {
    const { memberLines, repeatedKeys, uniquePlaces } = alignment;

    const occurrences = new Map<string, number>();

    const steps: Array<SiblingStep> = [];

    for (const node of nodes) {
        const { children, group, key, line, members } = partsOf(node);

        const index = occurrences.get(key) ?? 0;

        occurrences.set(key, index + 1);

        const id = JSON.stringify([key, index]);

        const exact = exactPath ? places.get(id) : undefined;

        const unique = !repeatedKeys.has(key);

        const matched = exact ?? (unique ? uniquePlaces.get(key) : undefined);

        const place: Place = matched ?? { children: new Map<string, Place>(), members: new Map<string, Line>(), order: [] };

        const canKeep = canAdd && !places.has(id) && (isBaseline || unique || group);

        const needsHeader = group && !place.header && place.members.size === 0;

        if (line) {
            place.line ??= { cells: new Map(), node: line };

            place.line.cells.set(column, line);
        }

        for (const member of members) {
            const memberKey = keyOf(member);

            // The API attaches members to the first concept occurrence in each period.
            // The first displayed placement owns the row even when a later tree puts its cell elsewhere.
            let entry = memberLines.get(memberKey);

            if (!entry) {
                if (!matched && !canKeep) continue;

                entry = { cells: new Map(), node: member };

                memberLines.set(memberKey, entry);

                place.members.set(memberKey, entry);

                // The newest placement controls the total's position. Older members precede a trailing total.
                const trailingTotal = place.order.at(-1) === null;

                place.order.splice(place.order.length - Number(trailingTotal), 0, memberKey);
            }

            entry.cells.set(column, member);
        }

        // An ancestor found by key moved in this period. Its descendants still need their own unique key
        // to cross the different parent path, even when their immediate parent is the same concept.
        addPeriod(
            place.children, children, column, retainPlain, isBaseline, alignment,
            exactPath && (!matched || matched === exact), Boolean(matched) || canKeep,
        );

        // A valueless older wrapper can still carry a subgroup after its own members align elsewhere.
        if (needsHeader && (place.members.size > 0 || (!place.line && place.children.size > 0))) {
            place.header = node;

            place.order = (node.children ?? []).flatMap<null | string>((child) => {
                const childKey = keyOf(child);

                if (childKey === key) return [null];

                return place.members.has(childKey) ? [childKey] : [];
            });
        }

        if (place.header && place.line && !place.order.includes(null)) place.order.push(null);

        if (matched) {
            const placeId = findPlaceId(places, matched, matched === exact ? id : undefined);

            if (placeId !== undefined) steps.push({ kind: "anchor", placeId });

            continue;
        }

        const hasNumericLine = typeof line?.value === "number";

        const keepPlain = retainPlain || (unique && hasNumericLine);

        if (!canKeep || (!place.header && !place.line) || (!keepPlain && !place.header && !place.members.size && !place.children.size)) continue;

        steps.push({ id, kind: "insert", place });

        if (unique) uniquePlaces.set(key, place);
    }

    insertAnchored(places, steps);
}

export function reportedTreeRows(periods: ReadonlyArray<PresentationPeriod>): Array<TreeRow> {
    const places = new Map<string, Place>();

    const columns = periods.map((period, index) => ({
        index,
        nodes: period.facts.filter(node => "concept" in node),
        preliminary: period.preliminary,
    }));

    const repeatedKeys = new Set<string>();

    // A key repeated in any column is ambiguous outside its exact path in every column.
    for (const { nodes } of columns) recordRepeatedKeys(nodes, new Set(), repeatedKeys);

    const alignment: Alignment = { memberLines: new Map(), repeatedKeys, uniquePlaces: new Map() };

    // A sparse release can promote a row to the root. Take the hierarchy from the latest full report
    // while keeping each cell and its filing node in the original column.
    const baseline = columns.find(column => !column.preliminary && column.nodes.length > 0);

    const ordered = baseline ? [baseline, ...columns.filter(column => column !== baseline)] : columns;

    for (const { index, nodes, preliminary } of ordered) {
        const isBaseline = places.size === 0;

        addPeriod(places, nodes, index, isBaseline || Boolean(preliminary), isBaseline, alignment);
    }

    const rows: Array<TreeRow> = [];

    const usedChartIds = new Set<string>();

    function push(node: Node, cells: Map<number, Node>, path: ReadonlyArray<string>, parentId: null | string, depth: number, hasChildren: boolean, isTotal: boolean, withMembers = false) {
        const key = keyOf(node);

        const id = JSON.stringify(path);

        // An existing concept link resolves to the first occurrence. Further occurrences get path links.
        const chartId = usedChartIds.has(key) ? `path:${id}` : key;

        usedChartIds.add(key);

        const companyLabel = nonBlank(node.company_label);

        const taxonomyLabel = nonBlank(node.label);

        const label = companyLabel ?? taxonomyLabel ?? node.concept;

        const alternateLabel = companyLabel && taxonomyLabel && taxonomyLabel !== companyLabel ? taxonomyLabel : null;

        // Keep label changes across periods separate from proven key identity: record distinct prior captions in `title`.
        const priorCompanyLabels = new Set<string>();

        for (const cellNode of cells.values()) {
            const cellCaption = nonBlank(cellNode.company_label);

            if (cellCaption && cellCaption !== label && cellCaption !== alternateLabel) {
                priorCompanyLabels.add(cellCaption);
            }
        }

        const priorLabelNote = priorCompanyLabels.size > 0 ? `Previously: ${[...priorCompanyLabels].join(", ")}` : null;

        const dimensions = node.dimensions?.length ? dimensionsText(node.dimensions) : null;

        const titleParts = [alternateLabel, priorLabelNote, dimensions].filter(Boolean);

        rows.push({
            chartId,
            depth,
            hasChildren,
            id,
            isTotal,
            label,
            metricId: key,
            nodes: cells,
            parentId,
            preserve: Boolean(node.dimensions?.length || isGroup(node) || withMembers),
            title: titleParts.length > 0 ? titleParts.join(" · ") : undefined,
            values: Object.fromEntries(periods.map((period, index) => [period.label, cells.get(index)?.value])),
        });

        return id;
    }

    function flatten(branch: Map<string, Place>, parentPath: ReadonlyArray<string>, parentId: null | string, depth: number) {
        for (const [id, place] of branch) {
            const path = [...parentPath, id];

            const emitLine = (lineParent: null | string, lineDepth: number) => {
                const line = place.line;

                if (!line) return;

                const lineId = push(line.node, line.cells, [...path, "line"], lineParent, lineDepth, place.children.size > 0 || (!place.header && place.members.size > 0), Boolean(line.node.is_total || place.header || place.members.size > 0), place.members.size > 0);

                flatten(place.children, path, lineId, lineDepth + 1);

                if (!place.header) emitMembers(lineId, lineDepth + 1);
            };

            const emitMembers = (idOfParent: string, memberDepth: number) => {
                for (const key of place.order) {
                    if (key === null) {
                        emitLine(idOfParent, memberDepth);

                        continue;
                    }

                    const member = place.members.get(key);

                    if (member) push(member.node, member.cells, [...path, key], idOfParent, memberDepth, false, false);
                }
            };

            if (place.header) {
                const headerId = push(place.header, new Map(), [...path, "header"], parentId, depth, true, false);

                emitMembers(headerId, depth + 1);

                if (!place.line) flatten(place.children, path, headerId, depth + 1);
            }
            else {
                emitLine(parentId, depth);
            }
        }
    }

    flatten(places, [], null, 0);

    return rows;
}
