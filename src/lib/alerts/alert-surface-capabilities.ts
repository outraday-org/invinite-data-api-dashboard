import type { AlertSurfaceVerdict } from "./alert-surface-fields";

/**
 * Surface D's (this dashboard's) cross-cutting capabilities: one entry per row of invinite's
 * `tasks-julian/todo-0/alert-surface-parity/capability-matrix.md` (S1–S4 subjects, X1–X29 cross-cutting) plus `FIRE`
 * ("this surface's condition fires end to end"). `offered` names the DOOR a person reaches as `<repo path>::<token>`
 * (the button / menu item handler, or the API call / hook it runs — never a type or a label); the census reads it off
 * disk and fails when the file or the token in non-comment code is gone. Census: `alert-surface-parity.test.ts`.
 */
export const CAPABILITY_ROWS = [
    "S1",
    "S2",
    "S3",
    "S4",
    "X1",
    "X2",
    "X3",
    "X4",
    "X5",
    "X6",
    "X7",
    "X8",
    "X9",
    "X10",
    "X11",
    "X12",
    "X13",
    "X14",
    "X15",
    "X16",
    "X17",
    "X18",
    "X19",
    "X20",
    "X21",
    "X22",
    "X23",
    "X24",
    "X25",
    "X26",
    "X27",
    "X28",
    "X29",
    "FIRE",
] as const;

export type CapabilityRow = (typeof CAPABILITY_ROWS)[number];

export type CapabilityVerdict = AlertSurfaceVerdict | { offered: { pin: string } };

export const DASHBOARD_CAPABILITIES: Record<CapabilityRow, CapabilityVerdict> = {
    // Subjects and scope.
    S1: { offered: { pin: "src/components/alerts/alert-subject-picker.tsx::alertSubjectLimit(context) > 1" } },
    // The picker is required only where the type's schema requires a subject; an empty set is the market.
    S2: { offered: { pin: "src/components/alerts/alert-form-view.tsx::required={CONDITION_FIELDS[state.type].some(" } },
    S3: { offered: { pin: "src/components/alerts/alert-form-view.tsx::<MacroConditionFields" } },
    S4: { offered: { pin: "src/components/alerts/alert-subject-picker.tsx::logoUrl={subject.logoUrl}" } },
    // Cross-cutting.
    X1: { offered: { pin: "src/components/alerts/alert-editor.tsx::useApiMutation(\"createAlert\"" } },
    X2: { offered: { pin: "src/components/alerts/alert-editor.tsx::useApiMutation(\"updateAlert\"" } },
    X3: { offered: { pin: "src/components/alerts/alert-editor.tsx::check.mutateAsync({ body, validateOnly: true })" } },
    X4: { offered: { pin: "src/components/alerts/use-alert-actions.tsx::useApiMutation(\"pauseAlert\"" } },
    X5: { offered: { pin: "src/components/alerts/alert-form-view.tsx::\"pause_until\"" } },
    X6: { offered: { pin: "src/components/alerts/use-alert-actions.tsx::useApiMutation(\"deleteAlert\"" } },
    X7: { offered: { pin: "src/components/alerts/use-alert-actions.tsx::useApiMutation(\"batchAlerts\"" } },
    X8: { offered: { pin: "src/components/alerts/alert-detail-view.tsx::search={{ from: alert.id }}" } },
    X9: { offered: { pin: "src/components/alerts/use-alert-actions.tsx::useApiMutation(\"testAlert\"" } },
    X10: { offered: { pin: "src/components/alerts/alert-form-view.tsx::<WebhookPicker" } },
    X11: { offered: { pin: "src/components/alerts/use-webhook-actions.tsx::useApiMutation(\"rotateWebhookSecret\"" } },
    X12: { offered: { pin: "src/components/alerts/webhook-form-view.tsx::set({ bodyTemplate: event.target.value })" } },
    X13: { offered: { pin: "src/routes/alerts/webhooks/$id.tsx::useWebhookDeliveriesInfinite(" } },
    X14: { owed: { reason: "the detail page only links to /alerts/events?alert_id=; `useAlertEventsForAlertInfinite` has no caller", task: 11 } },
    X15: { offered: { pin: "src/routes/alerts/events.tsx::useLiveAlerts(" } },
    X16: { offered: { pin: "src/components/alerts/alert-form-view.tsx::triggerFieldsFor(state.type)" } },
    X17: { offered: { pin: "src/components/alerts/alert-form-view.tsx::<ActiveWindowFields" } },
    X18: { offered: { pin: "src/components/alerts/alert-user-dialogs.tsx::useApiMutation(\"batchAlertUsers\"" } },
    X19: { offered: { pin: "src/components/alerts/alert-form-view.tsx::<MetadataFields" } },
    X20: { offered: { pin: "src/routes/alerts/scripts/index.tsx::useAlertTemplates(true)" } },
    X21: { offered: { pin: "src/components/alerts/script-upload-dialog.tsx::useApiMutation(\"createScriptVersion\"" } },
    X22: { offered: { pin: "src/components/alerts/alerts-list-view.tsx::<AlertStatusBadge" } },
    X23: { byDesign: "the API is the store: there is no mirror whose sync state could lag" },
    X24: { byDesign: "the GET /v1/alerts contract has no q or sort parameter; a Data API change first (README Deferred)" },
    X25: { offered: { pin: "src/components/alerts/alerts-list-view.tsx::exportConfig={{ dataset: \"alerts\"" } },
    X26: { byDesign: "owner decision deferred: no product AI on the customer surfaces (README)" },
    X27: { byDesign: "the customer surfaces deliver to webhooks; there is no automation builder to hand a condition to" },
    X28: { offered: { pin: "src/routes/alerts/route.tsx::plansAlerts(me)" } },
    // Audited 2026-12-04: the detail page prints catalog codes (8-K items, Form 4 codes, dividend types, halt reasons)
    // and the macro events / families / series as stored codes, where the form names them.
    X29: { owed: { reason: "the detail view prints catalog and macro codes raw (`valueText` → `enumWords`) where the form names them", task: 11 } },
    FIRE: { byDesign: "a D alert fires to the customer's webhook, not Invinite's ingress; Task 13 compares its stored condition with the main app's mirror" },
};
