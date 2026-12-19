import type { ReactNode } from "react";

import type { ScreenCombinator, ScreenGroupNode, ScreenLeafNode } from "@/lib/screen/screen-state";

import { Button } from "@/components/ui/button";
import { SegmentedButtons } from "@/components/ui/segmented-buttons";
import { SCREEN_LIMITS } from "@/lib/screen/screen-state";
import { cn } from "@/lib/utils";

const combinatorOptions: ReadonlyArray<{ label: string; value: ScreenCombinator }> = [
    { label: "Match all", value: "and" },
    { label: "Match any", value: "or" },
];

/** Nested groups step in with a left rule so the structure stays visible at phone width. */
const depthClasses = {
    1: "bg-card",
    2: "border-l-primary/50 bg-muted/20 border-l-4 pl-2.5 sm:pl-4",
    3: "border-l-primary/30 bg-background border-l-4 pl-2.5 sm:pl-4",
} as const;

export function ScreenGroupEditor({
    depth = 1,
    group,
    hasAvailableFields,
    onAddFilter,
    onAddGroup,
    onCombinatorChange,
    onRemoveGroup,
    onRemoveNode,
    path = "Group 1",
    renderLeaf,
    totalLeaves,
}: {
    depth?: number;
    group: ScreenGroupNode;
    hasAvailableFields: boolean;
    onAddFilter: (groupId: string) => void;
    onAddGroup: (groupId: string) => void;
    onCombinatorChange: (groupId: string, combinator: ScreenCombinator) => void;
    onRemoveGroup?: (groupId: string) => void;
    onRemoveNode: (parentGroupId: string, nodeId: string, childIndex: number) => void;
    path?: string;
    renderLeaf: (
        leaf: ScreenLeafNode,
        info: { index: number; label: string; onRemove: () => void; path: string },
    ) => ReactNode;
    totalLeaves: number;
}) {
    const canAddFilter = hasAvailableFields
        && totalLeaves < SCREEN_LIMITS.maxLeaves
        && group.children.length < SCREEN_LIMITS.maxChildren;

    const canAddGroup = depth < SCREEN_LIMITS.maxDepth
        && group.children.length < SCREEN_LIMITS.maxChildren;

    return (
        <div
            aria-label={`${path} (${group.combinator === "and" ? "Match all" : "Match any"})`}
            className={cn("flex min-w-0 flex-col gap-3 rounded-lg border p-2.5 sm:p-4", depthClasses[Math.min(depth, 3) as 1 | 2 | 3])}
            data-depth={depth}
            data-screen-group-path={path}
            data-screen-node-id={group.id}
            role="group"
        >
            <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
                <div className="flex min-w-0 flex-wrap items-center gap-2">
                    <span className="text-muted-foreground font-mono text-xs">{path}</span>
                    <SegmentedButtons
                        aria-label={`${path} match mode`}
                        onChange={combinator => onCombinatorChange(group.id, combinator)}
                        options={combinatorOptions}
                        value={group.combinator}
                    />
                </div>
                {depth > 1 && onRemoveGroup
                    ? (
                            <Button onClick={() => onRemoveGroup(group.id)} size="sm" type="button" variant="outline">
                                {`Remove ${path}`}
                            </Button>
                        )
                    : null}
            </div>
            {group.children.length === 0
                ? <p className="text-muted-foreground text-xs" role="status">This group is empty. Add a filter or remove it before running.</p>
                : (
                        <div className="flex min-w-0 flex-col gap-3">
                            {group.children.map((child, index) => child.kind === "leaf"
                                ? (
                                        <div className="min-w-0" data-screen-node-id={child.id} key={child.id}>
                                            {renderLeaf(child, {
                                                index,
                                                label: `${path} filter ${index + 1}`,
                                                onRemove: () => onRemoveNode(group.id, child.id, index),
                                                path: `${path} → Filter ${index + 1}`,
                                            })}
                                        </div>
                                    )
                                : (
                                        <ScreenGroupEditor
                                            depth={depth + 1}
                                            group={child}
                                            hasAvailableFields={hasAvailableFields}
                                            key={child.id}
                                            onAddFilter={onAddFilter}
                                            onAddGroup={onAddGroup}
                                            onCombinatorChange={onCombinatorChange}
                                            onRemoveGroup={() => onRemoveNode(group.id, child.id, index)}
                                            onRemoveNode={onRemoveNode}
                                            path={`${path}.${index + 1}`}
                                            renderLeaf={renderLeaf}
                                            totalLeaves={totalLeaves}
                                        />
                                    ))}
                        </div>
                    )}
            <div className="flex flex-wrap items-center gap-2">
                <Button
                    data-screen-add-filter={group.id}
                    disabled={!canAddFilter}
                    onClick={() => onAddFilter(group.id)}
                    size="sm"
                    type="button"
                    variant="outline"
                >
                    {`Add filter to ${path}`}
                </Button>
                {depth < SCREEN_LIMITS.maxDepth
                    ? (
                            <Button
                                data-screen-add-group={group.id}
                                disabled={!canAddGroup}
                                onClick={() => onAddGroup(group.id)}
                                size="sm"
                                type="button"
                                variant="outline"
                            >
                                {`Add group to ${path}`}
                            </Button>
                        )
                    : null}
            </div>
        </div>
    );
}
