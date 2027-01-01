import { useNavigate } from "@tanstack/react-router";
import * as React from "react";
import { toast } from "sonner";

import type { AlertFormState, FieldErrors } from "@/lib/alerts/alert-form";
import type { Alert, AlertWriteDone } from "@/lib/api/types";

import { useAlertFormPickers } from "@/components/alerts/alert-form-pickers";
import { AlertFormView } from "@/components/alerts/alert-form-view";
import { LimitNotice } from "@/components/alerts/alert-parts";
import { useAlertUserOptions } from "@/components/alerts/alert-user-picker";
import { useMacroAccess } from "@/components/macro/macro-availability";
import { Button } from "@/components/ui/button";
import { ConfirmAction } from "@/components/ui/confirm-action";
import { ErrorState } from "@/components/ui/error-state";
import { Notice } from "@/components/ui/notice";
import {
    activeAlertSubjects,
    alertConditionChanged,
    fieldErrorsOf,
    removedAlertFilters,
    scriptDraftErrors,
    toCreateBody,
    toUpdateBody,
} from "@/lib/alerts/alert-form";
import { isHeld } from "@/lib/alerts/alert-hold";
import { indicatorCatalogState } from "@/lib/alerts/indicator-capabilities";
import { holdInfo } from "@/lib/alerts/labels";
import { createAlertSubjectLookup } from "@/lib/alerts/subject-lookup";
import { subjectEntriesOf, subjectEntriesWithApiProblems } from "@/lib/alerts/subject-selection-state";
import { ApiRequestError, paramProblemsOf } from "@/lib/api/errors";
import { endsSubmission, useApiMutation, useIdempotencyKey } from "@/lib/api/mutations";
import { ALERT_QUERY_KEYS, ALERT_USER_QUERY_KEYS, useAlertsQuota, useAlertTemplates, useIndicatorCatalogInfinite } from "@/lib/api/queries";
import { useApiKeyStore } from "@/lib/stores/api-key-store";

const isAlert = (value: Alert | AlertWriteDone): value is Alert =>
    "type" in value;

/** The toast of a saved alert: a warning with the bar counts when the write's own answer says it waits for history. */
function toastSaved(id: string, result: Alert | AlertWriteDone) {
    if (!isAlert(result) || !isHeld(result)) {
        toast.success(`Alert ${id} saved`);

        return;
    }

    const info = holdInfo(result.hold);

    toast.warning(`Alert ${id} saved`, { description: `${info.text}. ${info.next}` });
}

function stateWithSubjectProblems(state: AlertFormState, error: unknown, condition: unknown): AlertFormState {
    if (!(error instanceof ApiRequestError) || typeof condition !== "object" || condition === null) return state;

    const selection = activeAlertSubjects(state);

    if (!selection.enabled) return state;

    return { ...state, subjects: subjectEntriesWithApiProblems(selection.entries, Object.fromEntries(Object.entries(condition)), paramProblemsOf(error)) };
}

const clearSubjectErrors = (errors: FieldErrors): FieldErrors => Object.fromEntries(
    Object.entries(errors).filter(([field]) => !["condition.cik", "condition.ciks", "condition.subjects", "condition.symbol", "condition.symbols"].includes(field)),
);

function errorsAfterDraftChange(errors: FieldErrors, state: AlertFormState, next: AlertFormState) {
    if (state.type !== next.type) return {};

    const visible = next.subjects !== state.subjects || next.filingScope !== state.filingScope ? clearSubjectErrors(errors) : errors;

    const conditionChanged = next.condition !== state.condition || next.macroSeriesConflict !== state.macroSeriesConflict;

    const triggerChanged = next.trigger !== state.trigger || next.window !== state.window;

    return conditionChanged || triggerChanged
        ? Object.fromEntries(Object.entries(visible).filter(([field]) =>
                !(conditionChanged && field.startsWith("condition."))
                && !(triggerChanged && (field === "trigger" || field.startsWith("trigger."))),
            ))
        : visible;
}

type FilterConfirmation = { draft: AlertFormState; wire: string; filters: Array<string> };

function useFilterConfirmation(state: AlertFormState) {
    const [proposal, setProposal] = React.useState<FilterConfirmation | null>(null);

    const visible = proposal?.draft === state ? proposal : null;

    return {
        admit: (draft: AlertFormState, body: unknown, filters: Array<string>, approval?: FilterConfirmation) => {
            const wire = JSON.stringify(body);

            if (approval) return approval.draft === draft && approval.wire === wire;

            if (!filters.length) return true;

            setProposal({ draft, filters, wire });

            return false;
        },
        dialog: (onConfirm: (approval: FilterConfirmation) => void) => visible && (
            <ConfirmAction
                confirmLabel="Remove filters and continue"
                effect={`This change removes: ${visible.filters.join(", ")}. The alert may match more events.`}
                onConfirm={() => {
                    setProposal(null);

                    onConfirm(visible);
                }}
                onOpenChange={(open) => { if (!open) setProposal(null); }}
                open
                title="Remove saved filters?"
            />
        ),
    };
}

/** What a refused write shows: field errors for a 400, else one outcome (a conflict, a limit, any other error). */
export type WriteOutcome
    = | null
        | { error: unknown; kind: "conflict" | "error" }
        | { kind: "valid" };

/** A refused write on the form: a 400's problems under their fields, a 409 `conflict` as its own notice, else an outcome. */
export function outcomeOf(error: unknown): {
    errors: FieldErrors;
    outcome: WriteOutcome;
} {
    if (error instanceof ApiRequestError && (error.status === 400
        || ((error.status === 404 || error.status === 503)
            && (error.body.param?.startsWith("condition.") || error.body.errors?.some(problem => problem.param?.startsWith("condition."))))))
        return { errors: fieldErrorsOf(error), outcome: null };

    if (
        error instanceof ApiRequestError
        && error.status === 409
        && error.code === "conflict"
    )
        return { errors: {}, outcome: { error, kind: "conflict" } };

    return { errors: {}, outcome: { error, kind: "error" } };
}

const LIMIT_CODES = new Set([
    "alert_user_limit_reached",
    "alert_user_paused",
    "Forbidden",
    "plan_required",
]);

/** A quota / plan / end-user refusal (`LimitNotice`), not a field or a transport problem. */
const isLimit = (error: unknown) =>
    error instanceof ApiRequestError && LIMIT_CODES.has(error.code);

/** A limit refusal with the quota's numbers, read on request (one `limit=1` list page, no credits). */
function LimitWithQuota({ error }: { error: unknown }) {
    const [wantQuota, setWantQuota] = React.useState(false);

    const quota = useAlertsQuota(wantQuota);

    return (
        <LimitNotice
            error={error}
            onLoadQuota={() => setWantQuota(true)}
            quota={quota.data?.meta.quota ?? null}
        />
    );
}

/** The outcome above the form's buttons: valid (Check), a conflict with Reload, a limit, else the error card. */
function WriteOutcomeNotice({
    onReload,
    outcome,
}: {
    onReload?: () => void;
    outcome: WriteOutcome;
}) {
    if (!outcome) return null;

    if (outcome.kind === "valid")
        return (
            <Notice badge="Valid" title="The API accepted this alert">
                Nothing was created: Check runs every test of a create (body, plan, coverage, webhooks, quotas, end user) without writing.
            </Notice>
        );

    if (outcome.kind === "conflict") {
        return (
            <Notice
                badge="Conflict"
                title="This alert changed elsewhere since you opened it"
            >
                <p>
                    Your changes were not saved. Reload to edit the current
                    version (your edits here are dropped).
                </p>
                {onReload && (
                    <Button
                        className="mt-2"
                        onClick={onReload}
                        size="sm"
                        type="button"
                        variant="outline"
                    >
                        Reload the alert
                    </Button>
                )}
            </Notice>
        );
    }

    if (isLimit(outcome.error)) return <LimitWithQuota error={outcome.error} />;

    if (outcome.error instanceof ApiRequestError && outcome.error.status === 503) {
        return (
            <Notice badge="Unavailable" title="Alerts are currently disabled on the API">
                {outcome.error.message || "Alerts are switched off right now. Your discovery filters can still be saved locally."}
            </Notice>
        );
    }

    const uncertain = !endsSubmission(outcome.error);

    return (
        <div className="flex flex-col gap-2">
            <ErrorState
                error={outcome.error}
                title="The API refused the alert"
            />
            {uncertain && (
                <Notice badge="Uncertain" title="Outcome uncertain — reconcile before retrying">
                    <p>
                        The request did not receive a final answer, so the alert may already exist. Check your
                        {" "}
                        <a className="text-primary underline-offset-4 hover:underline" href="/alerts">
                            existing alerts
                        </a>
                        {" "}
                        before retrying. Nothing is retried automatically; submitting the same alert again reuses the same Idempotency-Key.
                    </p>
                </Notice>
            )}
        </div>
    );
}

/**
 * `/alerts/new`: the form, "Check" (`validate_only`, nothing created) and Create with ONE `Idempotency-Key` per
 * submission (a double click or a retry after a lost answer creates one alert). A created alert opens its page.
 */
export function CreateAlertForm(props: {
    duplicate?: boolean;
    initial: AlertFormState;
    initialScriptId?: string;
}) {
    const scope = useApiKeyStore(store => store.apiKeyUpdatedAt);

    return <CreateAlertFormBody {...props} key={scope} scope={scope} />;
}

function CreateAlertFormBody({
    duplicate = false,
    initial,
    initialScriptId,
    scope,
}: {
    duplicate?: boolean;
    initial: AlertFormState;
    initialScriptId?: string;
    scope: number;
}) {
    const navigate = useNavigate();

    const macroAccess = useMacroAccess();

    const [state, setState] = React.useState<AlertFormState>(() => ({
        ...initial,
        subjects: initial.subjects ?? subjectEntriesOf(initial.condition),
    }));

    const [subjectLookup] = React.useState(() =>
        createAlertSubjectLookup(useApiKeyStore.getState().apiKey ?? undefined),
    );

    const [duplicateOf] = React.useState(() => duplicate ? initial : null);

    const confirmation = useFilterConfirmation(state);

    const [errors, setErrors] = React.useState<FieldErrors>({});

    const [outcome, setOutcome] = React.useState<WriteOutcome>(null);

    const templates = useAlertTemplates(state.type === "indicator");

    const endUserOptions = useAlertUserOptions(state.externalUserId);

    const pickers = useAlertFormPickers(state, setState, initialScriptId);

    const indicatorCatalog = useIndicatorCatalogInfinite({ enabled: (state.type === "indicator" && state.indicatorMode === "structured" && !state.indicatorPreset) || state.type === "script" });

    const capabilities = indicatorCatalogState(indicatorCatalog);

    const scriptVersions = pickers.scriptOptions?.verifiedVersions;

    const scriptIssues = scriptDraftErrors(state, scriptVersions);

    // A create naming a new end user creates it; an end user's usage counts its alerts (A4).
    const create = useApiMutation("createAlert", {
        invalidates: [ALERT_QUERY_KEYS.list, ALERT_USER_QUERY_KEYS.users],
    });

    const check = useApiMutation("createAlert", { invalidates: [] });

    const idempotency = useIdempotencyKey();

    const active = React.useRef(true);

    const submitting = React.useRef(false);

    const draft = React.useRef(state);

    React.useEffect(() => {
        draft.current = state;
    }, [state]);

    React.useEffect(() => {
        active.current = true;

        return () => {
            active.current = false;
        };
    }, []);

    const current = () =>
        active.current && useApiKeyStore.getState().apiKeyUpdatedAt === scope;

    const bodyOrErrors = (now: number) => {
        const { body, errors: local } = toCreateBody(
            draft.current,
            templates.data?.data ?? [],
            now,
            scriptVersions,
            capabilities,
        );

        setErrors(local);

        setOutcome(null);

        return Object.keys(local).length > 0 ? null : body;
    };

    const fail = (error: unknown, submittedCondition: unknown) => {
        const next = outcomeOf(error);

        const nextState = stateWithSubjectProblems(draft.current, error, submittedCondition);

        subjectLookup.invalidate?.(activeAlertSubjects(nextState).entries.filter(entry => entry.status === "error").map(entry => entry.input));

        draft.current = nextState;

        setState(nextState);

        setErrors(next.errors);

        setOutcome(next.outcome);
    };

    const onSubmit = async (approval?: FilterConfirmation) => {
        if (!current() || submitting.current) return;

        const now = Date.now();

        const body = bodyOrErrors(now);

        if (!body) return;

        const removed = duplicateOf?.type === body.type ? removedAlertFilters(duplicateOf, body.condition) : [];

        if (!confirmation.admit(draft.current, body, removed, approval)) return;

        submitting.current = true;

        const idempotencyKey = idempotency.keyFor(body);

        const submitted = JSON.stringify(body);

        const unchanged = () => current() && JSON.stringify(toCreateBody(draft.current, templates.data?.data ?? [], now, scriptVersions, capabilities).body) === submitted;

        try {
            const result = await create.mutateAsync({ body, idempotencyKey });

            if (!current()) return;

            idempotency.settle(null);

            if (!isAlert(result)) return;

            toastSaved(result.id, result);

            void navigate({ params: { id: result.id }, to: "/alerts/$id" });
        }
        catch (error) {
            if (!current()) return;

            idempotency.settle(error);

            if (unchanged()) fail(error, body.condition);
        }
        finally {
            submitting.current = false;
        }
    };

    const onCheck = async () => {
        if (!current() || submitting.current) return;

        const now = Date.now();

        const body = bodyOrErrors(now);

        if (!body) return;

        submitting.current = true;

        const submitted = JSON.stringify(body);

        const unchanged = () =>
            current()
            && JSON.stringify(
                toCreateBody(draft.current, templates.data?.data ?? [], now, scriptVersions, capabilities).body,
            ) === submitted;

        try {
            await check.mutateAsync({ body, validateOnly: true });

            if (unchanged()) setOutcome({ kind: "valid" });
        }
        catch (error) {
            if (unchanged()) fail(error, body.condition);
        }
        finally {
            submitting.current = false;
        }
    };

    return (
        <>
            <AlertFormView
                endUserOptions={endUserOptions}
                errors={errors}
                indicatorCatalog={indicatorCatalog}
                macroAccess={macroAccess}
                mode="create"
                notice={<WriteOutcomeNotice outcome={outcome} />}
                onChange={(next) => {
                    setErrors(previous => errorsAfterDraftChange(previous, state, next));

                    draft.current = next;

                    setState(next);

                    setOutcome(null);
                }}
                onCheck={() => void onCheck()}
                onSubmit={() => void onSubmit()}
                pending={{ check: check.isPending, submit: create.isPending }}
                scriptIssues={scriptIssues}
                scriptOptions={pickers.scriptOptions}
                state={state}
                subjectLookup={subjectLookup}
                templates={{
                    data: templates.data?.data ?? [],
                    error: templates.error,
                    isLoading: templates.isLoading,
                }}
                webhookOptions={pickers.webhookOptions}
            />
            {pickers.dialog}
            {confirmation.dialog(approval => void onSubmit(approval))}
        </>
    );
}

/**
 * `/alerts/$id?edit=true`: the form of the stored alert; Save replaces dirty sections only with the
 * `version` the form was loaded at — a 409 `conflict` says "changed elsewhere" and offers a reload, never a blind retry.
 */
export function EditAlertForm(props: {
    alert: Alert;
    initial: AlertFormState;
    onDone: () => void;
    onReload: () => void;
}) {
    const scope = useApiKeyStore(store => store.apiKeyUpdatedAt);

    return <EditAlertFormBody {...props} key={scope} scope={scope} />;
}

function EditAlertFormBody({
    alert,
    initial,
    onDone,
    onReload,
    scope,
}: {
    alert: Alert;
    initial: AlertFormState;
    onDone: () => void;
    onReload: () => void;
    scope: number;
}) {
    const macroAccess = useMacroAccess();

    const [state, setState] = React.useState<AlertFormState>(() => ({
        ...initial,
        subjects: initial.subjects ?? subjectEntriesOf(initial.condition),
    }));

    const [subjectLookup] = React.useState(() =>
        createAlertSubjectLookup(useApiKeyStore.getState().apiKey ?? undefined),
    );

    // The version the form was loaded at: a background refetch of the alert must not move it (the conflict check).
    const [saved] = React.useState(() => ({ state, version: alert.version }));

    const confirmation = useFilterConfirmation(state);

    const [errors, setErrors] = React.useState<FieldErrors>({});

    const [outcome, setOutcome] = React.useState<WriteOutcome>(null);

    const templates = useAlertTemplates(state.type === "indicator");

    const endUserOptions = useAlertUserOptions(state.externalUserId);

    const pickers = useAlertFormPickers(state, setState);

    const indicatorCatalog = useIndicatorCatalogInfinite({ enabled: (state.type === "indicator" && state.indicatorMode === "structured" && !state.indicatorPreset) || state.type === "script" });

    const capabilities = indicatorCatalogState(indicatorCatalog);

    const scriptVersions = pickers.scriptOptions?.verifiedVersions;

    const scriptIssues = alertConditionChanged(state, saved.state) ? scriptDraftErrors(state, scriptVersions) : {};

    const update = useApiMutation("updateAlert", {
        invalidates: [
            ALERT_QUERY_KEYS.list,
            ALERT_QUERY_KEYS.alert,
            ALERT_USER_QUERY_KEYS.users,
        ],
    });

    const active = React.useRef(true);

    const submitting = React.useRef(false);

    const draft = React.useRef(state);

    React.useEffect(() => {
        draft.current = state;
    }, [state]);

    React.useEffect(() => {
        active.current = true;

        return () => {
            active.current = false;
        };
    }, []);

    const current = () =>
        active.current && useApiKeyStore.getState().apiKeyUpdatedAt === scope;

    const onSubmit = async (approval?: FilterConfirmation) => {
        if (!current() || submitting.current) return;

        const now = Date.now();

        const { body, errors: local } = toUpdateBody(
            draft.current,
            saved,
            templates.data?.data ?? [],
            now,
            scriptVersions,
            capabilities,
        );

        setErrors(local);

        setOutcome(null);

        if (!body || Object.keys(local).length > 0 || Object.keys(body).length === 1) return;

        const removed = removedAlertFilters(saved.state, "condition" in body ? body.condition : undefined);

        if (!confirmation.admit(draft.current, body, removed, approval)) return;

        submitting.current = true;

        const submitted = JSON.stringify(body);

        const unchanged = () => current() && JSON.stringify(toUpdateBody(draft.current, saved, templates.data?.data ?? [], now, scriptVersions, capabilities).body) === submitted;

        try {
            const result = await update.mutateAsync({ body, id: alert.id });

            if (!current()) return;

            toastSaved(alert.id, result);

            onDone();
        }
        catch (error) {
            if (!unchanged()) return;

            const next = outcomeOf(error);

            const nextState = stateWithSubjectProblems(draft.current, error, "condition" in body ? body.condition : undefined);

            subjectLookup.invalidate?.(activeAlertSubjects(nextState).entries.filter(entry => entry.status === "error").map(entry => entry.input));

            draft.current = nextState;

            setState(nextState);

            setErrors(next.errors);

            setOutcome(next.outcome);
        }
        finally {
            submitting.current = false;
        }
    };

    return (
        <>
            <AlertFormView
                endUserOptions={endUserOptions}
                errors={errors}
                indicatorCatalog={indicatorCatalog}
                macroAccess={macroAccess}
                mode="edit"
                notice={
                    <WriteOutcomeNotice onReload={onReload} outcome={outcome} />
                }
                onCancel={onDone}
                onChange={(next) => {
                    setErrors(previous => errorsAfterDraftChange(previous, state, next));

                    draft.current = next;

                    setState(next);

                    setOutcome(null);
                }}
                onSubmit={() => void onSubmit()}
                pending={{ check: false, submit: update.isPending }}
                scriptIssues={scriptIssues}
                scriptOptions={pickers.scriptOptions}
                state={state}
                subjectLookup={subjectLookup}
                templates={{
                    data: templates.data?.data ?? [],
                    error: templates.error,
                    isLoading: templates.isLoading,
                }}
                validateSubjects={alertConditionChanged(state, saved.state)}
                webhookOptions={pickers.webhookOptions}
            />
            {pickers.dialog}
            {confirmation.dialog(approval => void onSubmit(approval))}
        </>
    );
}
