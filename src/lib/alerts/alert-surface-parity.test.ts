import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";

import type { AlertType } from "@/lib/api/types";

import { ALERT_TYPE_FIELDS } from "@/lib/api/operations.gen";

import type { AlertFieldManifest, AlertManifestField } from "./alert-control-kinds";
import type { CapabilityVerdict } from "./alert-surface-capabilities";
import type { AlertSurfaceVerdict } from "./alert-surface-fields";

import {
    CONTROL_CLASS_OF_EDITOR,
    isLegalControl,
    readAlertFieldManifest,
} from "./alert-control-kinds";
import { CAPABILITY_ROWS, DASHBOARD_CAPABILITIES } from "./alert-surface-capabilities";
import { DASHBOARD_FIELD_VERDICTS } from "./alert-surface-fields";
import { resolveAlertFieldControl } from "./condition-fields";

// The twin of invinite's `shared/alerts/alert-surface-parity.guard.test.ts` for surface D (this dashboard): every
// field of the pinned `alert-field-manifest.json` and every capability row of the parity matrix gets exactly one
// verdict — `offered` (a control legal for the field's kind, read from the resolver the form draws with; a door pin
// for a capability), `byDesign` with a reason, or `owed` naming the task that closes it.

const REPO = join(__dirname, "..", "..", "..");

const ROSTER_FILE = "src/lib/alerts/condition-fields.ts";

const manifest = readAlertFieldManifest(
    JSON.parse(readFileSync(join(REPO, "alert-field-manifest.json"), "utf8")),
);

type FieldVerdict = AlertSurfaceVerdict | { offered: { control: string } };

const keyOf = (field: Pick<AlertManifestField, "path" | "type">) => `${field.type}.${field.path}`;

/** The manifest paths a path's ancestors could be: `a.b[].c` → `a.b[]`, `a.b`, `a`. */
function ancestorPaths(path: string): Array<string> {
    const steps = path.split(".");

    const out: Array<string> = [];

    for (let length = steps.length - 1; length > 0; length -= 1) {
        const prefix = steps.slice(0, length).join(".");

        out.push(prefix);

        if (prefix.endsWith("[]")) out.push(prefix.slice(0, -2));
    }

    return out;
}

type Census = {
    failures: Array<string>;
    verdicts: Map<string, FieldVerdict>;
};

/** The field census over a manifest and a verdict roster (pure: the planted-defect cells run it on copies). */
function fieldCensus(
    target: AlertFieldManifest,
    roster: Readonly<Record<string, AlertSurfaceVerdict>>,
    resolve: (type: AlertType, path: string) => keyof typeof CONTROL_CLASS_OF_EDITOR = resolveAlertFieldControl,
): Census {
    const failures: Array<string> = [];

    const verdicts = new Map<string, FieldVerdict>();

    const rows = target.fields.filter(field => field.kind !== "subject");

    const known = new Set(target.fields.map(keyOf));

    const byKey = new Map(rows.map(field => [keyOf(field), field]));

    // Ancestors first, so a leaf can read its nearest ancestor's settled verdict.
    const ordered = [...rows].sort((left, right) => left.path.split(".").length - right.path.split(".").length);

    for (const field of ordered) {
        const key = keyOf(field);

        const own = Object.hasOwn(roster, key) ? roster[key] : undefined;

        if (own !== undefined) {
            verdicts.set(key, own);

            continue;
        }

        const ancestor = ancestorPaths(field.path)
            .map(path => verdicts.get(`${field.type}.${path}`))
            .find(verdict => verdict !== undefined);

        if (ancestor && !("offered" in ancestor)) {
            verdicts.set(key, ancestor);

            continue;
        }

        const editor = Object.hasOwn(ALERT_TYPE_FIELDS, field.type) ? resolve(field.type as AlertType, field.path) : "not-drawn";

        const control = CONTROL_CLASS_OF_EDITOR[editor];

        if (control === null) {
            failures.push(`\`${key}\` (kind \`${field.kind}\`) has no row on surface \`D\`; add a control in \`${ROSTER_FILE}\` or a \`byDesign\` reason.`);

            continue;
        }

        if (!isLegalControl(target, field.kind, control)) {
            failures.push(`\`${key}\` (kind \`${field.kind}\`) is drawn on surface \`D\` with \`${editor}\` (control \`${control}\`), which is not legal for kind \`${field.kind}\` (legal: ${target.controlKinds[field.kind].join(", ")}); fix the control in \`${ROSTER_FILE}\` or add an \`owed\` / \`byDesign\` row.`);

            continue;
        }

        verdicts.set(key, { offered: { control } });
    }

    for (const key of Object.keys(roster)) {
        if (!known.has(key))
            failures.push(`\`${key}\` has a row on surface \`D\` but no field in the manifest; delete the stale row.`);
        else if (!byKey.has(key))
            failures.push(`\`${key}\` is a subject field (graded by the S1–S4 capability rows); delete its field row.`);
    }

    return { failures, verdicts };
}

/** Strips `//` and block comments, keeping string and template literals intact (a token in a comment is no door). */
function codeOf(source: string): string {
    let out = "";

    let index = 0;

    while (index < source.length) {
        const char = source[index];

        const next = source[index + 1];

        if (char === "/" && next === "/") {
            while (index < source.length && source[index] !== "\n") index += 1;

            continue;
        }

        if (char === "/" && next === "*") {
            const end = source.indexOf("*/", index + 2);

            index = end === -1 ? source.length : end + 2;

            continue;
        }

        if (char === "\"" || char === "'" || char === "`") {
            let end = index + 1;

            while (end < source.length && source[end] !== char) end += source[end] === "\\" ? 2 : 1;

            out += source.slice(index, end + 1);

            index = end + 1;

            continue;
        }

        out += char;

        index += 1;
    }

    return out;
}

/** The capability census over a roster, reading every pin under `root` (pure: a planted cell passes a fixture root). */
function capabilityFailures(roster: Readonly<Record<string, CapabilityVerdict>>, root: string): Array<string> {
    const failures: Array<string> = [];

    const rows = new Set<string>(CAPABILITY_ROWS);

    for (const row of CAPABILITY_ROWS)
        if (!Object.hasOwn(roster, row)) failures.push(`capability \`${row}\` has no verdict on surface \`D\`; add a door pin or a \`byDesign\` reason.`);

    for (const [row, verdict] of Object.entries(roster)) {
        if (!rows.has(row)) failures.push(`capability \`${row}\` is not a matrix row; delete it.`);

        if ("byDesign" in verdict && verdict.byDesign.trim() === "")
            failures.push(`capability \`${row}\` is byDesign without a reason.`);

        if ("owed" in verdict && (!Number.isInteger(verdict.owed.task) || verdict.owed.reason.trim() === ""))
            failures.push(`capability \`${row}\` is owed without a task and a reason.`);

        if (!("offered" in verdict)) continue;

        const [path, token] = verdict.offered.pin.split("::", 2);

        if (!path || !token) {
            failures.push(`capability \`${row}\`: pin \`${verdict.offered.pin}\` is not \`<path>::<token>\`.`);

            continue;
        }

        const file = join(root, path);

        if (!existsSync(file)) {
            failures.push(`capability \`${row}\`: pinned file \`${path}\` does not exist.`);

            continue;
        }

        if (!codeOf(readFileSync(file, "utf8")).includes(token))
            failures.push(`capability \`${row}\`: pinned door \`${token}\` is not in the code of \`${path}\`.`);
    }

    return failures;
}

describe("alert surface parity — surface D fields", () => {
    const census = fieldCensus(manifest, DASHBOARD_FIELD_VERDICTS);

    it("reads the manifest's controlKinds (every kind has a row, every row names a known class)", () => {
        expect(Object.keys(manifest.controlKinds).sort()).toEqual(
            ["boolean", "catalog", "closed", "identifier", "number", "open", "open+known", "structure", "subject"],
        );
    });

    it("gives every manifest field exactly one verdict, with a legal control where offered", () => {
        expect(census.failures).toEqual([]);

        const graded = manifest.fields.filter(field => field.kind !== "subject").map(keyOf).sort();

        expect([...census.verdicts.keys()].sort()).toEqual(graded);
    });

    it("never writes an empty reason, and names a task on every owed row", () => {
        for (const [key, verdict] of Object.entries(DASHBOARD_FIELD_VERDICTS)) {
            if ("byDesign" in verdict) expect(verdict.byDesign.trim(), key).not.toBe("");
            else {
                expect(Number.isInteger(verdict.owed.task), key).toBe(true);

                expect(verdict.owed.reason.trim(), key).not.toBe("");
            }
        }
    });

    it("grades every leaf under an offered structured editor through the resolver", () => {
        // `amount_change` is offered as a structured editor: its leaves are graded on their own controls.
        expect(census.verdicts.get("dividend.amount_change")).toEqual({ offered: { control: "structured_editor" } });

        expect(census.verdicts.get("dividend.amount_change.direction")).toEqual({ offered: { control: "named_picker" } });

        expect(census.verdicts.get("fundamental_metric.rules[].metric_id")).toEqual({ offered: { control: "named_picker" } });

        expect(census.verdicts.get("fundamental_metric.rules[].value")).toEqual({ offered: { control: "numeric_with_unit" } });

        // Task 11 (G8 / G22): the `allOf`-wrapped indicator condition, its operands and filters are structured editors
        // whose leaves are graded on their own controls — the indicator and its series by name from the catalog.
        for (const path of ["condition", "condition.lhs", "filters", "filters.children[].condition.rhs", "evaluation", "condition.lhs.params"])
            expect(census.verdicts.get(`indicator.${path}`), path).toEqual({ offered: { control: "structured_editor" } });

        for (const path of ["condition.lhs.indicator_id", "condition.rhs.series_key", "filters.children[].children[].condition.lhs.indicator_id"])
            expect(census.verdicts.get(`indicator.${path}`), path).toEqual({ offered: { control: "name_search" } });

        expect(census.verdicts.get("indicator.condition.comparator")).toEqual({ offered: { control: "named_picker" } });

        // G9: a chain node's version and the script's alert ids by name; the series inputs a structured editor.
        expect(census.verdicts.get("script.nodes[].script_version_id")).toEqual({ offered: { control: "name_search" } });

        expect(census.verdicts.get("script.alert_ids")).toEqual({ offered: { control: "name_search" } });

        expect(census.verdicts.get("script.series_inputs")).toEqual({ offered: { control: "structured_editor" } });

        // G10: the open+known lists offer their known values with free entry.
        for (const key of ["news.sources", "news_keyword.sources", "insider_sale_notice.relationships", "filing.form_types"])
            expect(census.verdicts.get(key), key).toEqual({ offered: { control: "combobox_free_entry" } });
    });

    it("planted: a new manifest field reds the census with the fix in its message", () => {
        const planted: AlertFieldManifest = {
            ...manifest,
            fields: [...manifest.fields, { kind: "closed", path: "planted_field", type: "news" }],
        };

        expect(fieldCensus(planted, DASHBOARD_FIELD_VERDICTS).failures).toEqual([
            "`news.planted_field` (kind `closed`) has no row on surface `D`; add a control in `src/lib/alerts/condition-fields.ts` or a `byDesign` reason.",
        ]);
    });

    it("planted: removing a roster row reds the census", () => {
        const { "price_reminder.weekday": _removed, ...roster } = DASHBOARD_FIELD_VERDICTS;

        expect(fieldCensus(manifest, roster).failures).toEqual([
            expect.stringContaining("`price_reminder.weekday` (kind `number`) is drawn on surface `D` with `weekday-select` (control `named_picker`), which is not legal for kind `number`"),
        ]);

        const { "indicator.template.version": _version, ...withoutVersion } = DASHBOARD_FIELD_VERDICTS;

        expect(fieldCensus(manifest, withoutVersion).failures).toEqual([
            "`indicator.template.version` (kind `number`) has no row on surface `D`; add a control in `src/lib/alerts/condition-fields.ts` or a `byDesign` reason.",
        ]);
    });

    it("planted: a stale row (its field gone from the manifest) reds the census", () => {
        const planted: AlertFieldManifest = {
            ...manifest,
            fields: manifest.fields.filter(field => keyOf(field) !== "price_reminder.days"),
        };

        expect(fieldCensus(planted, DASHBOARD_FIELD_VERDICTS).failures).toEqual([
            "`price_reminder.days` has a row on surface `D` but no field in the manifest; delete the stale row.",
        ]);
    });

    it("planted: a control illegal for the kind reds the census, naming both", () => {
        const failures = fieldCensus(manifest, DASHBOARD_FIELD_VERDICTS, (type, path) =>
            type === "price" && path === "level" ? "token-input" : resolveAlertFieldControl(type, path)).failures;

        expect(failures).toEqual([
            expect.stringContaining("`price.level` (kind `number`) is drawn on surface `D` with `token-input` (control `free_text`), which is not legal for kind `number`"),
        ]);
    });
});

describe("alert surface parity — surface D capabilities", () => {
    const fixtures: Array<string> = [];

    afterAll(() => {
        for (const dir of fixtures) rmSync(dir, { force: true, recursive: true });
    });

    it("has one verdict per matrix row, and every pinned door is in the code", () => {
        expect(Object.keys(DASHBOARD_CAPABILITIES).sort()).toEqual([...CAPABILITY_ROWS].sort());

        expect(capabilityFailures(DASHBOARD_CAPABILITIES, REPO)).toEqual([]);
    });

    it("planted: a pinned door renamed in a fixture copy reds the census", () => {
        const pin = DASHBOARD_CAPABILITIES.X9;

        if (!("offered" in pin)) throw new Error("X9 is pinned in this cell");

        const [path = "", token = ""] = pin.offered.pin.split("::", 2);

        const root = mkdtempSync(join(tmpdir(), "alert-parity-"));

        fixtures.push(root);

        cpSync(join(REPO, "src"), join(root, "src"), { recursive: true });

        const file = join(root, path);

        writeFileSync(file, readFileSync(file, "utf8").replaceAll(token, token.replace("testAlert", "renamedTestAlert")));

        expect(capabilityFailures(DASHBOARD_CAPABILITIES, root)).toEqual([
            `capability \`X9\`: pinned door \`${token}\` is not in the code of \`${path}\`.`,
        ]);
    });

    it("planted: a pin that survives only in a comment reds the census", () => {
        expect(capabilityFailures({ ...DASHBOARD_CAPABILITIES, X1: { offered: { pin: "src/components/alerts/alert-editor.tsx::Check\" (`validate_only`" } } }, REPO)).toEqual([
            "capability `X1`: pinned door `Check\" (`validate_only`` is not in the code of `src/components/alerts/alert-editor.tsx`.",
        ]);
    });

    it("planted: a missing row reds the census", () => {
        const { X25: _x25, ...roster } = DASHBOARD_CAPABILITIES;

        expect(capabilityFailures(roster, REPO)).toEqual([
            "capability `X25` has no verdict on surface `D`; add a door pin or a `byDesign` reason.",
        ]);
    });
});

/** Every `owed` row left in either roster (alert-surface-parity Task 13: none may stay). */
function owedRows(
    fields: Readonly<Record<string, AlertSurfaceVerdict>>,
    capabilities: Readonly<Record<string, CapabilityVerdict>>,
): Array<string> {
    return [
        ...Object.entries(fields).flatMap(([key, verdict]) => ("owed" in verdict ? [`field ${key}`] : [])),
        ...Object.entries(capabilities).flatMap(([row, verdict]) => ("owed" in verdict ? [`capability ${row}`] : [])),
    ];
}

describe("alert surface parity — no owed row (Task 13)", () => {
    it("holds no owed field and no owed capability", () => {
        expect(owedRows(DASHBOARD_FIELD_VERDICTS, DASHBOARD_CAPABILITIES)).toEqual([]);
    });

    it("planted: an owed field and an owed capability red it by name", () => {
        expect(
            owedRows(
                { ...DASHBOARD_FIELD_VERDICTS, "news.planted": { owed: { task: 13, reason: "planted" } } },
                { ...DASHBOARD_CAPABILITIES, X6: { owed: { task: 13, reason: "planted" } } },
            )
        ).toEqual(["field news.planted", "capability X6"]);
    });
});
