/**
 * Surface D's (this dashboard's) field verdicts that the resolver cannot give: every manifest field whose drawn
 * control (`resolveAlertFieldControl` → `CONTROL_CLASS_OF_EDITOR`) is missing or illegal for its kind carries a row
 * here — `byDesign` with a reason, or `owed` naming the invinite `alert-surface-parity` task that closes it. A field
 * with no row is graded `offered` from the control the form really draws. A leaf (a manifest path whose ancestor is a
 * manifest row) without its own row inherits its nearest ancestor's `byDesign` / `owed`, never an `offered`.
 * Census: `alert-surface-parity.test.ts`. The task that closes a gap deletes its row (Task 13: none is left).
 */
export type AlertSurfaceVerdict
    = | { byDesign: string }
        | { owed: { reason: string; task: number } };

export const DASHBOARD_FIELD_VERDICTS: Readonly<Record<string, AlertSurfaceVerdict>> = {
    "indicator.template.version": { byDesign: "the form binds a template by key; an absent version is the template's current one (the API default)" },
    // The manifest calls a weekday a `number` (0 = Sunday); the form picks it by its NAME, which `controlKinds` has no
    // row for under `number`. Not a missing control: a manifest-kind question for the upstream manifest.
    "price_reminder.days": { byDesign: "weekdays (0 = Sunday) are picked by name as checkboxes, never typed as numbers" },
    "price_reminder.weekday": { byDesign: "the weekday (0 = Sunday) is picked by name, never typed as a number" },
};
