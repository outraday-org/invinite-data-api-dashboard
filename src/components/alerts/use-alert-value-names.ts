import * as React from "react";

import type { AlertPersonField } from "@/lib/alerts/alert-person-options";
import type { Alert } from "@/lib/api/types";

import { useScriptOptions } from "@/components/alerts/alert-form-pickers";
import { bareCik, formattedCik } from "@/lib/alerts/alert-person-options";
import { knownValuesOf } from "@/lib/alerts/condition-fields";
import { familyLabels, MACRO_FAMILIES, macroEventLabel, macroSeriesLabel } from "@/lib/alerts/macro-condition";
import { ALERT_TYPE_FIELDS } from "@/lib/api/operations.gen";
import { useAlertPersonOptions } from "@/lib/api/queries";
import { isRecord } from "@/lib/guards";
import {
    useDividendTypeNames,
    useFilingItemNames,
    useHaltReasonNames,
    useIndicatorCatalog,
    useInsiderTransactionCodeNames,
} from "@/lib/reference/catalog-labels";

/**
 * How the alert detail names the stored codes the form names (invinite alert-surface-parity Task 11, X29): catalog
 * names for the four catalogued fields, the macro menus' labels, the manifest's known-value labels, the insiders /
 * managers by name, an indicator by its catalog name, a script version by its script. A code nothing names (yet, or
 * ever) is returned as stored.
 */
export type AlertValueNames = {
    /** A stored entry of condition field `field` in the form's words. */
    code: (field: string, code: string) => string;
    /** An indicator id by its catalog name. */
    indicator: (id: string) => string;
};

const PERSON_FIELDS: Partial<Record<string, AlertPersonField>> = { managers: "managers", owners: "owners" };

const stringsOf = (value: unknown): Array<string> =>
    Array.isArray(value) ? value.filter((entry): entry is string => typeof entry === "string") : typeof value === "string" ? [value] : [];

const usesIndicators = (alert: Alert, condition: Record<string, unknown>) =>
    alert.type === "indicator" || condition.series_inputs !== undefined || condition.nodes !== undefined;

/** One alert's names; each read runs only when the alert carries the field it names. */
export function useAlertValueNames(alert: Alert): AlertValueNames {
    const condition: Record<string, unknown> = isRecord(alert.condition) ? alert.condition : {};

    const has = (field: string) => condition[field] !== undefined;

    const dividendTypes = useDividendTypeNames(has("dividend_types"));

    const haltReasons = useHaltReasonNames(has("reason_codes"));

    const filingItems = useFilingItemNames(has("items"));

    const transactionCodes = useInsiderTransactionCodeNames(has("codes"));

    const indicators = useIndicatorCatalog(usesIndicators(alert, condition));

    const personField = alert.type === "insider_trade" && has("owners")
        ? "owners"
        : alert.type === "holder_change" && has("managers") ? "managers" : null;

    // The alert's own subjects are the issuers its people were picked among (the form's issuer scope).
    const issuers = [...new Set([...stringsOf(condition.cik), ...stringsOf(condition.ciks), ...stringsOf(condition.symbol), ...stringsOf(condition.symbols)])].sort();

    const people = useAlertPersonOptions({ enabled: personField !== null, field: personField ?? "owners", issuers });

    const versionId = typeof condition.script_version_id === "string" ? condition.script_version_id : "";

    const scripts = useScriptOptions(alert.type === "script" && versionId !== "", versionId);

    const known = React.useMemo(() => new Map<string, Map<string, string>>(ALERT_TYPE_FIELDS[alert.type].condition.flatMap((field) => {
        const values = knownValuesOf(field.source);

        return values ? [[field.name, new Map(values.map(entry => [entry.value, entry.label] as const))] as const] : [];
    })), [alert.type]);

    const personNames = React.useMemo(() => new Map((people.data?.people ?? []).map(person => [person.cik, person.name] as const)), [people.data]);

    const script = scripts.scripts.find(item => item.id === scripts.scriptId);

    const version = scripts.versions.find(item => item.id === versionId);

    return {
        code: (field, code) => {
            switch (field) {
                case "codes":
                    return transactionCodes(code);

                case "dividend_types":
                    return dividendTypes(code);

                case "items":
                    return filingItems(code);

                case "macro_events":
                    return macroEventLabel(code);

                case "macro_families":
                    return (MACRO_FAMILIES as ReadonlyArray<string>).includes(code) ? familyLabels[code as keyof typeof familyLabels] : code;

                case "macro_series_ids":
                    return macroSeriesLabel(code);

                case "reason_codes":
                    return haltReasons(code);

                case "script_version_id":
                    return script && version ? `${script.name} · version ${version.version}` : code;

                default:
                    break;
            }

            if (PERSON_FIELDS[field]) return personNames.get(bareCik(code)) ?? formattedCik(code);

            return known.get(field)?.get(code) ?? code;
        },
        indicator: indicators.nameOf,
    };
}
