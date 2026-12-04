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
    // G8 / G22: the single-element `allOf` around the condition and its operands has no `type`, so
    // `AlertStructuredValue` draws one text input for the whole object (operand pickers are owed too). Leaves inherit.
    "indicator.condition": { owed: { reason: "G8 / G22: the `allOf`-wrapped condition is drawn as one text input; no operand pickers", task: 11 } },
    // G22 again: `evaluation` is a single-element `allOf` too (script and indicator), drawn as a text input.
    "indicator.evaluation": { owed: { reason: "G22: the `allOf`-wrapped evaluation is drawn as one text input", task: 11 } },
    "indicator.filters": { owed: { reason: "G8 / G22: the `allOf`-wrapped filters are drawn as one text input", task: 11 } },
    "indicator.template.version": { byDesign: "the form binds a template by key; an absent version is the template's current one (the API default)" },
    // G1: owners and managers are typed as CIK chips; Task 4 adds the person picker over /v1/insider-trades and /v1/holders.
    "insider_trade.owners": { owed: { reason: "G1: reporting persons are typed as CIK chips, not searched by name", task: 4 } },
    "holder_change.managers": { owed: { reason: "G1: 13F managers are typed as CIK chips, not searched by name", task: 4 } },
    "fundamental_metric.rules[].value": { owed: { reason: "a rule's threshold (a decimal string on the wire) is a plain text box, with no numeric field or unit", task: 11 } },
    // G10: free chips with no known values; Task 11 routes every open+known field to one known-value picker.
    "insider_sale_notice.relationships": { owed: { reason: "G10: free chips without the manifest's known relationships", task: 11 } },
    "news.sources": { owed: { reason: "G10: free chips without the manifest's known news sources", task: 11 } },
    "news_keyword.sources": { owed: { reason: "G10: free chips without the manifest's known news sources", task: 11 } },
    // The manifest calls a weekday a `number` (0 = Sunday); the form picks it by its NAME, which `controlKinds` has no
    // row for under `number`. Not a missing control: a manifest-kind question for the upstream manifest.
    "price_reminder.days": { byDesign: "weekdays (0 = Sunday) are picked by name as checkboxes, never typed as numbers" },
    "price_reminder.weekday": { byDesign: "the weekday (0 = Sunday) is picked by name, never typed as a number" },
    // G9: script structures drawn generically or as free text.
    "script.alert_ids": { owed: { reason: "G9: the script's alert ids are free chips, not a checklist of the version's ids", task: 11 } },
    "script.evaluation": { owed: { reason: "G22: the `allOf`-wrapped evaluation is drawn as one text input", task: 11 } },
    "script.nodes[].script_version_id": { owed: { reason: "G9: a node's script version is a free text box, not the version picker", task: 11 } },
    "script.nodes[].series_inputs": { owed: { reason: "G9: a generic key/value builder that ignores `ScriptSeriesInputInput`", task: 11 } },
    "script.series_inputs": { owed: { reason: "G9: a generic key/value builder that ignores `ScriptSeriesInputInput`", task: 11 } },
};
