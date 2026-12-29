import { Link } from "@tanstack/react-router";
import { BellPlus, Bookmark, Pencil, RotateCcw, Trash2 } from "lucide-react";
import * as React from "react";

import type {
    DiscoveryAlertPrefill,
    DiscoveryPreset,
    FilingPresetFilter,
    PresetDateRange,
    PresetLoadResult,
    TranscriptPresetFilter,
} from "@/lib/search/discovery-presets";

import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Notice } from "@/components/ui/notice";
import { ALERT_TYPE_INFO, plansAlerts } from "@/lib/alerts/labels";
import { useKeyState } from "@/lib/api/queries";
import {
    clearCorruptDiscoveryPresets,
    clearDiscoveryAlertPrefills,
    deleteDiscoveryPreset,
    DISCOVERY_PRESET_SCHEMA_VERSION,
    loadDiscoveryPresets,
    mapDiscoveryFilterToAlert,
    registerDiscoveryAlertPrefill,
    renameDiscoveryPreset,
    revalidatePresetForRestore,
    saveDiscoveryPreset,
} from "@/lib/search/discovery-presets";
import { useApiKeyStore } from "@/lib/stores/api-key-store";

type SurfaceFilter = {
    filter: FilingPresetFilter;
    surface: "filings";
} | {
    filter: TranscriptPresetFilter;
    surface: "transcripts";
};

function makePresetId(): string {
    if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
        return `dp_${crypto.randomUUID()}`;
    }

    return `dp_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

function presetSummaryBadges(preset: DiscoveryPreset): Array<string> {
    const badges: Array<string> = [];

    const { companyScope, dateRange } = preset.filter;

    if (companyScope.mode === "explicit") {
        badges.push(`${companyScope.companies.length} ${companyScope.companies.length === 1 ? "company" : "companies"}`);
    }

    if (dateRange.kind === "rolling") {
        badges.push(`Rolling ${dateRange.days}d`);
    }
    else if (dateRange.kind === "absolute") {
        badges.push([dateRange.from ?? "…", dateRange.to ?? "…"].join(" → "));
    }

    return badges;
}

/**
 * Reusable device-local saved filter bar and explicit alert opt-in handoff attached directly to existing
 * discovery search controls (`TranscriptSearchWorkspace` and `SecFilingSearch`).
 *
 * - Zero new routes, zero new alert editors, zero paid requests on reopen.
 * - Opt-in localStorage isolated by `me.account.id`; never reads storage during SSR.
 * - Saving a preset NEVER creates an alert; alert creation requires explicit confirmation and opens `/alerts/new`.
 */
export function DiscoveryPresetBar({
    alertsEnabled,
    current,
    invalidOwner = false,
    onOpenAlertEditor,
    onRestore,
}: {
    /** Override alerts availability (defaults to `me !== null && plansAlerts(me)`). */
    alertsEnabled?: boolean;
    current: SurfaceFilter;
    invalidOwner?: boolean;
    /** Optional test/caller callback when opening `/alerts/new?prefill=<token>`. */
    onOpenAlertEditor?: (token: string, prefill: DiscoveryAlertPrefill) => void;
    /** Called only after `revalidatePresetForRestore` succeeds. Updates drafts only (0 paid reads). */
    onRestore: (preset: DiscoveryPreset) => void;
}) {
    const { me } = useKeyState();

    const apiKeyUpdatedAt = useApiKeyStore(state => state.apiKeyUpdatedAt);

    const accountId = me?.account.id ?? null;

    const alertsAvailable = alertsEnabled ?? (me !== null && plansAlerts(me));

    const [loadResult, setLoadResult] = React.useState<PresetLoadResult>({ presets: [], reason: "", status: "ssr" });

    const [saveOpen, setSaveOpen] = React.useState(false);

    const [saveName, setSaveName] = React.useState("");

    const [rollingEnabled, setRollingEnabled] = React.useState(false);

    const [rollingDays, setRollingDays] = React.useState("30");

    const [renamingId, setRenamingId] = React.useState<null | string>(null);

    const [renameDraft, setRenameDraft] = React.useState("");

    const [feedback, setFeedback] = React.useState<null | { kind: "error" | "info"; text: string }>(null);

    const [alertConfirmOpen, setAlertConfirmOpen] = React.useState(false);

    const [alertIntent, setAlertIntent] = React.useState<"auto" | "earnings_call" | "event_countdown">("auto");

    const [pendingPrefill, setPendingPrefill] = React.useState<null | { prefill: DiscoveryAlertPrefill; token: string }>(null);

    // Load account-scoped presets after mount (SSR-safe) and invalidate transient UI on account switch.
    React.useEffect(() => {
        setSaveOpen(false);

        setRenamingId(null);

        setAlertConfirmOpen(false);

        setPendingPrefill(null);

        setFeedback(null);

        clearDiscoveryAlertPrefills();

        setLoadResult(loadDiscoveryPresets(accountId));
    }, [accountId, apiKeyUpdatedAt]);

    const surfacePresets = React.useMemo(
        () => loadResult.presets.filter(preset => preset.surface === current.surface),
        [current.surface, loadResult.presets],
    );

    const canOfferCountdown = current.surface === "transcripts"
        && current.filter.q.trim() === ""
        && current.filter.dateRange.kind === "none"
        && !current.filter.event
        && current.filter.source === "spoken"
        && current.filter.type !== "presentation"
        && current.filter.companyScope.mode === "explicit"
        && current.filter.companyScope.companies.length === 1;

    const effectiveIntent = canOfferCountdown && alertIntent === "event_countdown" ? "event_countdown" : "auto";

    const alertMapping = React.useMemo(
        () => mapDiscoveryFilterToAlert({
            alertsAvailable,
            filter: current.filter,
            intent: effectiveIntent,
            surface: current.surface,
        }),
        [alertsAvailable, current.filter, current.surface, effectiveIntent],
    );

    const canCreateAlert = !invalidOwner && alertMapping.supported;

    React.useEffect(() => {
        if (!canCreateAlert) {
            setAlertConfirmOpen(false);

            setPendingPrefill(null);
        }
    }, [canCreateAlert]);

    const handleSave = () => {
        if (!accountId) {
            setFeedback({ kind: "error", text: "Sign in with an API key before saving filters on this device." });

            return;
        }

        let dateRange: PresetDateRange = current.filter.dateRange;

        if (rollingEnabled) {
            const parsedDays = Number(rollingDays);

            if (!Number.isInteger(parsedDays) || parsedDays < 1) {
                setFeedback({ kind: "error", text: "Rolling window must be a positive whole number of days." });

                return;
            }

            dateRange = { days: parsedDays, kind: "rolling" };
        }

        const nowIso = new Date().toISOString();

        const preset: DiscoveryPreset = current.surface === "transcripts"
            ? {
                    filter: { ...current.filter, dateRange },
                    id: makePresetId(),
                    name: saveName.trim(),
                    surface: "transcripts",
                    updatedAt: nowIso,
                    version: DISCOVERY_PRESET_SCHEMA_VERSION,
                }
            : {
                    filter: { ...current.filter, dateRange },
                    id: makePresetId(),
                    name: saveName.trim(),
                    surface: "filings",
                    updatedAt: nowIso,
                    version: DISCOVERY_PRESET_SCHEMA_VERSION,
                };

        const result = saveDiscoveryPreset(accountId, preset);

        if (!result.ok) {
            setFeedback({ kind: "error", text: result.reason });

            return;
        }

        setLoadResult({ presets: result.presets, status: "ok" });

        setSaveName("");

        setRollingEnabled(false);

        setSaveOpen(false);

        setFeedback({ kind: "info", text: `Saved “${preset.name}” on this device only. No alert was created.` });
    };

    const handleReopen = (preset: DiscoveryPreset) => {
        const checked = revalidatePresetForRestore(preset);

        if (!checked.ok) {
            setFeedback({ kind: "error", text: `Could not restore “${preset.name}”: ${checked.reason}` });

            return;
        }

        // The filing route owns its scope; restoring only the other fields would silently retarget the search.
        if (preset.surface === "filings") {
            const saved = preset.filter.companyScope;

            const active = current.filter.companyScope;

            if (saved.mode !== active.mode || (saved.mode === "explicit" && active.mode === "explicit"
                && (saved.companies.length !== 1 || saved.companies[0].toUpperCase() !== active.companies[0]?.toUpperCase()))) {
                setFeedback({ kind: "error", text: `“${preset.name}” has a different filing scope. Reopen it from ${saved.mode === "all" ? "market-wide filings" : saved.companies.join(", ")}.` });

                return;
            }
        }

        onRestore(preset);

        setAlertConfirmOpen(false);

        setPendingPrefill(null);

        setFeedback({ kind: "info", text: `Restored “${preset.name}” into draft filters (no paid search was sent).` });
    };

    const handleRename = (presetId: string) => {
        const result = renameDiscoveryPreset(accountId, presetId, renameDraft);

        if (!result.ok) {
            setFeedback({ kind: "error", text: result.reason });

            return;
        }

        setLoadResult({ presets: result.presets, status: "ok" });

        setRenamingId(null);

        setRenameDraft("");

        setFeedback(null);
    };

    const handleDelete = (presetId: string, presetName: string) => {
        const result = deleteDiscoveryPreset(accountId, presetId);

        if (!result.ok) {
            setFeedback({ kind: "error", text: result.reason });

            return;
        }

        setLoadResult({ presets: result.presets, status: "ok" });

        setFeedback({ kind: "info", text: `Deleted “${presetName}” from this device.` });
    };

    const openAlertDisclosure = (intentOverride?: "auto" | "earnings_call" | "event_countdown") => {
        const nextIntent = intentOverride ?? effectiveIntent;

        const mapped = mapDiscoveryFilterToAlert({
            alertsAvailable,
            filter: current.filter,
            intent: nextIntent,
            surface: current.surface,
        });

        if (invalidOwner || !mapped.supported || !accountId) {
            setAlertConfirmOpen(true);

            setPendingPrefill(null);

            return;
        }

        const token = registerDiscoveryAlertPrefill(accountId, mapped.prefill);

        setPendingPrefill({ prefill: mapped.prefill, token });

        setAlertConfirmOpen(true);
    };

    return (
        <div className="bg-muted/20 flex flex-col gap-2 rounded-md border p-2.5 text-xs" data-testid="discovery-preset-bar">
            <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1.5">
                    <Bookmark className="text-muted-foreground size-3.5" />
                    <span className="font-medium">Saved filters</span>
                    <Badge variant="outline">This device only</Badge>
                    {accountId && <span className="text-muted-foreground">{`Account ${accountId}`}</span>}
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                    <Button
                        disabled={invalidOwner || !accountId || loadResult.status === "storage_unavailable" || loadResult.status === "corrupt"}
                        onClick={() => {
                            setSaveOpen(open => !open);

                            setFeedback(null);
                        }}
                        size="xs"
                        type="button"
                        variant="outline"
                    >
                        <Bookmark />
                        Save filter
                    </Button>

                    {alertMapping.supported
                        ? (
                                <Button
                                    disabled={invalidOwner}
                                    onClick={() => openAlertDisclosure()}
                                    size="xs"
                                    type="button"
                                    variant="outline"
                                >
                                    <BellPlus />
                                    Create alert from filter
                                </Button>
                            )
                        : (
                                <span
                                    className="text-muted-foreground inline-flex items-center gap-1"
                                    data-testid="alert-save-only-reason"
                                    title={alertMapping.reason}
                                >
                                    <Badge variant="secondary">Save-only</Badge>
                                    <span>{alertMapping.reason}</span>
                                </span>
                            )}
                </div>
            </div>

            {loadResult.status === "corrupt" && (
                <Notice
                    action={(
                        <Button
                            onClick={() => {
                                if (clearCorruptDiscoveryPresets(accountId)) {
                                    setLoadResult(loadDiscoveryPresets(accountId));

                                    setFeedback({ kind: "info", text: "Cleared corrupt saved filters for this account." });
                                }
                            }}
                            size="xs"
                            type="button"
                            variant="outline"
                        >
                            Clear corrupt data
                        </Button>
                    )}
                    badge="Corrupt storage"
                    title="Saved filters could not be read"
                >
                    {loadResult.reason}
                </Notice>
            )}

            {loadResult.status === "storage_unavailable" && (
                <Notice badge="Storage unavailable" title="Device-local storage is disabled">
                    {loadResult.reason}
                </Notice>
            )}

            {feedback && (
                <div
                    className={feedback.kind === "error" ? "text-destructive" : "text-muted-foreground"}
                    data-testid="preset-feedback"
                    role="status"
                >
                    {feedback.text}
                </div>
            )}

            {saveOpen && (
                <div className="bg-background flex flex-wrap items-end gap-2 rounded border p-2">
                    <div className="flex min-w-44 flex-1 flex-col gap-1">
                        <label className="text-muted-foreground" htmlFor="discovery-preset-save-name">Filter name</label>
                        <Input
                            aria-label="Filter name"
                            className="h-8 text-xs"
                            id="discovery-preset-save-name"
                            maxLength={80}
                            onChange={event => setSaveName(event.target.value)}
                            placeholder="e.g. NVDA Blackwell mentions"
                            value={saveName}
                        />
                    </div>

                    <label className="flex items-center gap-1.5 self-center">
                        <input
                            checked={rollingEnabled}
                            onChange={event => setRollingEnabled(event.target.checked)}
                            type="checkbox"
                        />
                        <span>Rolling window (days)</span>
                    </label>

                    {rollingEnabled && (
                        <Input
                            aria-label="Rolling days"
                            className="h-8 w-20 text-xs"
                            min={1}
                            onChange={event => setRollingDays(event.target.value)}
                            type="number"
                            value={rollingDays}
                        />
                    )}

                    <div className="flex items-center gap-1.5">
                        <Button disabled={invalidOwner} onClick={handleSave} size="xs" type="button">
                            Save on this device
                        </Button>
                        <Button onClick={() => setSaveOpen(false)} size="xs" type="button" variant="ghost">
                            Cancel
                        </Button>
                    </div>
                </div>
            )}

            {canCreateAlert && alertConfirmOpen && pendingPrefill && (
                <div className="bg-background flex flex-col gap-2 rounded border p-2.5" data-testid="alert-opt-in-disclosure">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                            <Badge variant="outline">{ALERT_TYPE_INFO[pendingPrefill.prefill.type].label}</Badge>
                            <span className="font-medium">Review alert scope before opening the editor</span>
                        </div>
                        {canOfferCountdown && (
                            <div className="flex items-center gap-1">
                                <Button
                                    onClick={() => {
                                        setAlertIntent("earnings_call");

                                        openAlertDisclosure("earnings_call");
                                    }}
                                    size="xs"
                                    type="button"
                                    variant={pendingPrefill.prefill.type === "earnings_call" ? "default" : "outline"}
                                >
                                    Call lifecycle
                                </Button>
                                <Button
                                    onClick={() => {
                                        setAlertIntent("event_countdown");

                                        openAlertDisclosure("event_countdown");
                                    }}
                                    size="xs"
                                    type="button"
                                    variant={pendingPrefill.prefill.type === "event_countdown" ? "default" : "outline"}
                                >
                                    Event countdown
                                </Button>
                            </div>
                        )}
                    </div>

                    <dl className="grid grid-cols-1 gap-1 sm:grid-cols-[8rem_minmax(0,1fr)]">
                        <dt className="text-muted-foreground">Scope</dt>
                        <dd>{pendingPrefill.prefill.disclosure.scopeLabel}</dd>
                        <dt className="text-muted-foreground">Companies</dt>
                        <dd>
                            {pendingPrefill.prefill.disclosure.explicitSubjects
                                ? pendingPrefill.prefill.disclosure.pinnedCompanies.join(", ")
                                : "All companies"}
                        </dd>
                        <dt className="text-muted-foreground">Time zone</dt>
                        <dd>{pendingPrefill.prefill.disclosure.timeZone}</dd>
                        <dt className="text-muted-foreground">Limits</dt>
                        <dd>{pendingPrefill.prefill.disclosure.limits.join(" · ")}</dd>
                        <dt className="text-muted-foreground">Destination</dt>
                        <dd>{pendingPrefill.prefill.disclosure.destination}</dd>
                    </dl>

                    <div className="flex flex-wrap items-center gap-2">
                        {onOpenAlertEditor
                            ? (
                                    <Button
                                        onClick={() => onOpenAlertEditor(pendingPrefill.token, pendingPrefill.prefill)}
                                        size="xs"
                                        type="button"
                                    >
                                        Open in alert editor
                                    </Button>
                                )
                            : (
                                    <Link
                                        className={buttonVariants({ size: "xs" })}
                                        search={{ prefill: pendingPrefill.token }}
                                        to="/alerts/new"
                                    >
                                        Open in alert editor
                                    </Link>
                                )}
                        <Button
                            onClick={() => {
                                setAlertConfirmOpen(false);

                                setPendingPrefill(null);
                            }}
                            size="xs"
                            type="button"
                            variant="ghost"
                        >
                            Cancel
                        </Button>
                    </div>
                </div>
            )}

            {surfacePresets.length > 0 && (
                <ul className="flex flex-wrap gap-1.5" data-testid="saved-presets-list">
                    {surfacePresets.map(preset => (
                        <li
                            className="bg-background flex flex-wrap items-center gap-1.5 rounded border px-2 py-1"
                            key={preset.id}
                        >
                            {renamingId === preset.id
                                ? (
                                        <>
                                            <Input
                                                aria-label={`Rename ${preset.name}`}
                                                className="h-6 w-36 text-xs"
                                                maxLength={80}
                                                onChange={event => setRenameDraft(event.target.value)}
                                                value={renameDraft}
                                            />
                                            <Button onClick={() => handleRename(preset.id)} size="xs" type="button">
                                                Save name
                                            </Button>
                                            <Button onClick={() => setRenamingId(null)} size="xs" type="button" variant="ghost">
                                                Cancel
                                            </Button>
                                        </>
                                    )
                                : (
                                        <>
                                            <span className="font-medium">{preset.name}</span>
                                            {presetSummaryBadges(preset).map(badge => (
                                                <Badge key={badge} variant="secondary">{badge}</Badge>
                                            ))}
                                            <Button
                                                aria-label={`Reopen ${preset.name}`}
                                                onClick={() => handleReopen(preset)}
                                                size="xs"
                                                type="button"
                                                variant="ghost"
                                            >
                                                <RotateCcw className="size-3" />
                                                Reopen
                                            </Button>
                                            <Button
                                                aria-label={`Rename ${preset.name}`}
                                                onClick={() => {
                                                    setRenamingId(preset.id);

                                                    setRenameDraft(preset.name);
                                                }}
                                                size="xs"
                                                type="button"
                                                variant="ghost"
                                            >
                                                <Pencil className="size-3" />
                                            </Button>
                                            <Button
                                                aria-label={`Delete ${preset.name}`}
                                                onClick={() => handleDelete(preset.id, preset.name)}
                                                size="xs"
                                                type="button"
                                                variant="ghost"
                                            >
                                                <Trash2 className="size-3" />
                                            </Button>
                                        </>
                                    )}
                        </li>
                    ))}
                </ul>
            )}
        </div>
    );
}
