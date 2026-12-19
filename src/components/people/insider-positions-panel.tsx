import * as React from "react";

import type { InsiderPositionRecord } from "@/lib/api/types";

import { InsiderPositionSourceDialog, PositionRequestProblem } from "@/components/sec/insider-position-source";
import { InsiderPositionsView } from "@/components/sec/insider-position-views";
import { Button } from "@/components/ui/button";
import { useInsiderPositions } from "@/lib/api/queries";

/**
 * The Positions tab of an insider's page: the same positions walk as the ticker's Insider trades → Positions tab
 * (`useInsiderPositions`), scoped by the reporting owner alone (`owner=`, every issuer). One snapshot per walk; a
 * restart refreshes it and closes the source dialog.
 */
export function InsiderPositionsPanel({ enabled, owner }: { enabled: boolean; owner: string }) {
    const [selection, setSelection] = React.useState<Parameters<typeof useInsiderPositions>[1]>(null);

    const [showIssues, setShowIssues] = React.useState(false);

    const positions = useInsiderPositions({ enabled, includeUnresolved: showIssues, limit: 50, owner }, enabled ? selection : null);

    const currentSelection = enabled && selection && selection.walkKey === positions.walkKey ? selection : null;

    // A changed scope, key or snapshot closes the source dialog, including if the old walk stays cached.
    if (selection && !currentSelection) setSelection(null);

    const rows = React.useMemo(() => positions.data?.pages.flatMap(page => page.data) ?? [], [positions.data]);

    const observationRows = React.useMemo(() => positions.observations.data?.pages.flatMap(page => page.data) ?? [], [positions.observations.data]);

    const onOpen = React.useCallback((record: InsiderPositionRecord) => {
        if (positions.walkKey) setSelection({ id: record.id, walkKey: positions.walkKey });
    }, [positions.walkKey]);

    const restart = () => {
        setSelection(null);

        positions.restart();
    };

    const noResolved = positions.meta?.resolved_count === 0
        && !positions.meta.readiness.pending_rebuild
        && positions.meta.readiness.status !== "pending"
        && !positions.errorState;

    return (
        <div className="flex flex-col gap-4">
            {positions.errorState && (
                <PositionRequestProblem
                    error={positions.error}
                    onRestart={restart}
                    operationId="listInsiderPositions"
                    state={positions.errorState}
                    title={positions.meta ? "Could not load more positions" : "Could not load positions"}
                />
            )}
            {positions.meta && positions.errorState?.kind !== "restart_required" && (
                <div>
                    <Button onClick={restart} size="sm" type="button" variant="outline">Refresh positions</Button>
                </div>
            )}
            {(positions.meta || positions.isLoading) && (
                <InsiderPositionsView
                    coverage={positions.coverage}
                    hasNextPage={positions.hasNextPage && positions.errorState?.kind !== "restart_required"}
                    isFetchingNextPage={positions.isFetchingNextPage}
                    isGenuineEmpty={positions.isGenuineEmpty || (!showIssues && noResolved)}
                    isLoading={positions.isLoading}
                    meta={positions.meta}
                    onLoadMore={() => positions.fetchNextPage()}
                    onOpen={onOpen}
                    onToggleIssues={() => setShowIssues(value => !value)}
                    rows={rows}
                    showIssues={showIssues}
                    singleOwner
                />
            )}
            {currentSelection && (
                <InsiderPositionSourceDialog
                    detail={positions.detail}
                    observationRows={{
                        error: positions.observations.error,
                        errorState: positions.observations.errorState,
                        hasData: !!positions.observations.data,
                        hasNextPage: positions.observations.hasNextPage,
                        isFetchingNextPage: positions.observations.isFetchingNextPage,
                        isLoading: positions.observations.isLoading,
                        onLoadMore: () => positions.observations.fetchNextPage(),
                        rows: observationRows,
                    }}
                    observationsEnabled={!!currentSelection.observationsEnabled}
                    onClose={() => setSelection(null)}
                    onEnableObservations={() => setSelection({ ...currentSelection, observationsEnabled: true })}
                    onRestart={restart}
                    open
                />
            )}
        </div>
    );
}
