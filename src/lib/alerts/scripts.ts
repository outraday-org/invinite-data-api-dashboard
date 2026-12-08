import type { AlertTemplate, JsonValue, Script, ScriptDiagnostic, ScriptVersion } from "@/lib/api/types";

import { formatNumber } from "@/lib/format";
import { isRecord } from "@/lib/guards";

/**
 * Hosted scripts and the built-in indicator templates (backend tasks/data-api-dashboard 2-alerts task 4), pure and
 * tested: the upload bounds (checked before anything is sent), the manifest's declared inputs read through guards
 * (the spec types `manifest` as a free object: chartlang's `inputs` = `{ [name]: { kind, defaultValue, title?, min?,
 * max?, step?, options? } }`), the alert ids a delete's 409 names, diagnostics by line.
 */

/** `source` of both creates: `maxLength` 204 800 (≈ 200 KB). */
export const SCRIPT_SOURCE_MAX = 204_800;

export const SCRIPT_NAME_MAX = 100;

export const SCRIPT_DESCRIPTION_MAX = 1000;

/** Versions per script ("at most 20"). */
export const SCRIPT_VERSIONS_MAX = 20;

/**
 * Why a source cannot be uploaded, or null. Counted in UTF-16 units (`length`), never fewer than the spec's characters,
 * so a refused source would also be refused by the API, and an accepted one is not over its limit.
 */
export function sourceProblem(source: string): null | string {
    if (source.trim() === "") return "The source is empty.";

    if (source.length > SCRIPT_SOURCE_MAX) return `The source has ${formatNumber(source.length)} characters; at most ${formatNumber(SCRIPT_SOURCE_MAX)} can be uploaded.`;

    return null;
}

/** The upload form's problems by field (`name`, `description`, `source`); empty = it may be sent. */
export function scriptUploadErrors(input: { description?: string; name?: string; source: string }, { needsName }: { needsName: boolean }): Record<string, string> {
    const errors: Record<string, string> = {};

    if (needsName) {
        const name = input.name?.trim() ?? "";

        if (name === "") errors.name = "A name is required.";
        else if (name.length > SCRIPT_NAME_MAX) errors.name = `At most ${SCRIPT_NAME_MAX} characters.`;

        if ((input.description?.trim().length ?? 0) > SCRIPT_DESCRIPTION_MAX) errors.description = `At most ${SCRIPT_DESCRIPTION_MAX} characters.`;
    }

    const source = sourceProblem(input.source);

    if (source) errors.source = source;

    return errors;
}

/** Whether another version can be uploaded (the 20-version limit). */
export function canAddVersion(script: Pick<Script, "version_count">) {
    return script.version_count < SCRIPT_VERSIONS_MAX;
}

export type DeclaredInput = {
    default: JsonValue | undefined;
    kind: string;
    max?: number;
    min?: number;
    name: string;
    options?: Array<number | string>;
    feedName?: string;
    step?: number;
    title: string;
};

const numberOf = (value: unknown) => (typeof value === "number" && Number.isFinite(value) ? value : undefined);

/** The declared inputs of a version's manifest (null manifest = a failed compile = none; an unknown shape = none). */
export function manifestInputs(manifest: unknown): Array<DeclaredInput> {
    if (!isRecord<JsonValue>(manifest) || !isRecord<JsonValue>(manifest.inputs)) return [];

    return Object.entries(manifest.inputs).flatMap(([name, descriptor]) => {
        if (!isRecord<JsonValue>(descriptor)) return [];

        const options = Array.isArray(descriptor.options)
            ? descriptor.options.filter((value): value is number | string => typeof value === "string" || typeof value === "number")
            : undefined;

        return [{
            default: descriptor.defaultValue ?? descriptor.default,
            feedName: typeof descriptor.name === "string" ? descriptor.name : undefined,
            kind: typeof descriptor.kind === "string" ? descriptor.kind : "unknown",
            max: numberOf(descriptor.max),
            min: numberOf(descriptor.min),
            name,
            options,
            step: numberOf(descriptor.step),
            title: typeof descriptor.title === "string" && descriptor.title.trim() ? descriptor.title : name,
        }];
    });
}

const SOURCE_FIELDS = ["open", "high", "low", "close", "hl2", "hlc3", "ohlc4", "hlcc4"];

/** Label only IDs actually declared by this exact compiled version. */
export function scriptAlertTitles(version: ScriptVersion | undefined, versionId: string): ReadonlyMap<string, string> {
    const manifest = version?.manifest;

    const titles = new Map<string, string>();

    if (!versionId || version?.id !== versionId || version.status !== "ok" || !isRecord(manifest)) return titles;

    const conditions = manifest.alertConditions;

    const entries = Array.isArray(conditions)
        ? conditions.flatMap(entry => isRecord(entry) && typeof entry.id === "string" ? [[entry.id, entry] as const] : [])
        : isRecord(conditions) ? Object.entries(conditions) : [];

    for (const [id, descriptor] of entries) {
        if (!version.alert_ids.includes(id) || !isRecord(descriptor)) continue;

        if (typeof descriptor.id === "string" && descriptor.id !== id) continue;

        const title = [descriptor.title, descriptor.name, descriptor.label, descriptor.message]
            .find((text): text is string => typeof text === "string" && text.trim() !== "");

        if (title) titles.set(id, title);
    }

    return titles;
}

export function scriptInputFits(input: DeclaredInput, value: unknown): boolean {
    switch (input.kind) {
        case "bool": return typeof value === "boolean";
        case "color":
        case "interval":
        case "session":
        case "string":
        case "symbol": return typeof value === "string";
        case "enum": return (typeof value === "string" || typeof value === "number") && Boolean(input.options?.includes(value));
        case "float":
        case "int":
            return typeof value === "number" && Number.isFinite(value)
                && (input.kind === "float" || Number.isInteger(value))
                && (input.min === undefined || value >= input.min)
                && (input.max === undefined || value <= input.max);
        case "price":
        case "time": return typeof value === "number" && Number.isFinite(value);
        case "source": return typeof value === "string" && SOURCE_FIELDS.includes(value);
        default: return false;
    }
}

const recordOf = (value: unknown) => isRecord(value) ? value : {};

export function scriptNodesOf(value: unknown) {
    return Array.isArray(value) ? value.filter(isRecord) : [];
}

export function compiledManifestOf(version: ScriptVersion | undefined) {
    const manifest = version?.manifest;

    return version?.status === "ok" && isRecord(manifest) && isRecord(manifest.inputs)
        && Object.values(manifest.inputs).every(input => isRecord(input) && typeof input.kind === "string")
        ? manifest
        : undefined;
}

const withoutResolvedBindings = (value: JsonValue): JsonValue => {
    if (!isRecord<JsonValue>(value)) return value;

    return Object.fromEntries(Object.entries(value).map(([key, binding]) => {
        if (!isRecord<JsonValue>(binding) || binding.kind !== "builtin_indicator") return [key, binding];

        const { resolved_script_version_id: _resolved, ...request } = binding;

        return [key, request];
    }));
};

/** A producer recompiles built-in bindings from their authored operands; never echo a cached system version ID. */
export function withoutResolvedScriptBindings(condition: Record<string, JsonValue>) {
    return {
        ...condition,
        ...(Object.hasOwn(condition, "series_inputs") ? { series_inputs: withoutResolvedBindings(condition.series_inputs) } : {}),
        ...(Array.isArray(condition.nodes)
            ? { nodes: condition.nodes.map(node =>
                    isRecord<JsonValue>(node) && Object.hasOwn(node, "series_inputs")
                        ? { ...node, series_inputs: withoutResolvedBindings(node.series_inputs) }
                        : node,
                ) }
            : {}),
    };
}

const versionOf = (record: Readonly<Record<string, unknown>>, versions: ReadonlyMap<string, ScriptVersion>) =>
    typeof record.script_version_id === "string" ? versions.get(record.script_version_id) : undefined;

const plotIdsOf = (manifest: ReturnType<typeof compiledManifestOf>) =>
    Array.isArray(manifest?.plots)
        ? manifest.plots.flatMap(plot =>
                isRecord(plot) && typeof plot.slotId === "string" ? [plot.slotId] : [],
            )
        : [];

export type ScriptFieldChoices = (path: string) => ReadonlyArray<string> | undefined;

/** Offer only declared external inputs and earlier producer nodes/slots; a retained stale value remains visible. */
export function scriptFieldChoices(
    condition: Readonly<Record<string, unknown>>,
    versions: ReadonlyMap<string, ScriptVersion>,
): ScriptFieldChoices {
    const nodes = scriptNodesOf(condition.nodes);

    return (path) => {
        const parts = path.split(".");

        const isNode = parts[1] === "nodes";

        const nodeIndex = isNode ? Number(parts[2]) : nodes.length;

        const owner = isNode ? nodes.find((_node, index) => index === nodeIndex) : condition;

        const [, ...bindingPath] = parts.slice(isNode ? 3 : 1);

        if (!owner || parts[isNode ? 3 : 1] !== "series_inputs") return undefined;

        if (bindingPath.length === 0) {
            const manifest = compiledManifestOf(versionOf(owner, versions));

            return manifestInputs(manifest).filter(input => input.kind === "external-series").map(input => input.name);
        }

        if (bindingPath.length !== 2) return undefined;

        const [key, property] = bindingPath;

        const binding = recordOf(recordOf(owner.series_inputs)[key]);

        if (binding.kind !== "script_output") return undefined;

        const earlier = nodes.slice(0, nodeIndex);

        if (property === "node_key") return earlier.flatMap(node => typeof node.node_key === "string" && node.node_key ? [node.node_key] : []);

        if (property !== "slot_id") return undefined;

        const producer = earlier.find(node => node.node_key === binding.node_key);

        return producer ? plotIdsOf(compiledManifestOf(versionOf(producer, versions))) : [];
    };
}

function scriptBindings(
    script: Readonly<Record<string, unknown>>,
    version: ScriptVersion | undefined,
    slotsByNode: ReadonlyMap<string, ReadonlyArray<string>>,
    path: string,
    symbol: unknown,
) {
    const manifest = compiledManifestOf(version);

    if (!manifest) return { [`${path}.script_version_id`]: script.script_version_id
        ? "Select the script that contains this exact compiled version. Its manifest is unavailable."
        : "Choose a compiled script version." };

    const issues: Record<string, string> = {};

    const inputs = manifestInputs(manifest);

    const values = recordOf(script.inputs);

    const bindings = recordOf(script.series_inputs);

    const scalarProblems = Object.entries(values).flatMap(([key, value]) => {
        const descriptor = inputs.find(input => input.name === key);

        return descriptor && scriptInputFits(descriptor, value) ? [] : [key];
    });

    if (scalarProblems.length) issues[`${path}.inputs`] = `Repair or remove incompatible inputs: ${scalarProblems.join(", ")}.`;

    const external = inputs.filter(input => input.kind === "external-series");

    const bindingProblems = external.flatMap(input => Object.hasOwn(bindings, input.name) ? [] : [`Bind ${input.name}`]);

    const feedNames = new Set<string>();

    for (const [key, raw] of Object.entries(bindings)) {
        const input = external.find(descriptor => descriptor.name === key);

        if (!input) {
            bindingProblems.push(`Remove obsolete binding ${key}`);

            continue;
        }

        if (input.feedName) {
            if (feedNames.has(input.feedName)) bindingProblems.push(`${key} shares feed ${input.feedName}`);

            feedNames.add(input.feedName);
        }

        const binding = recordOf(raw);

        if (binding.kind === "script_output" && (typeof binding.node_key !== "string"
            || typeof binding.slot_id !== "string" || !slotsByNode.get(binding.node_key)?.includes(binding.slot_id)))
            bindingProblems.push(`${key} must name a plot on an earlier producer node`);
        else if (binding.kind === "ohlc" && (typeof binding.field !== "string" || !SOURCE_FIELDS.includes(binding.field)))
            bindingProblems.push(`${key} must name an OHLC field`);
        else if (binding.kind === "builtin_indicator" && (!binding.indicator_id || !binding.series_key))
            bindingProblems.push(`${key} must name a built-in indicator and its series key`);
    }

    if (bindingProblems.length) issues[`${path}.series_inputs`] = `${bindingProblems.join("; ")}.`;

    const bare = (value: string) => value.split(":").at(-1)?.toUpperCase();

    const feeds = Array.isArray(manifest.requestedFeeds) ? manifest.requestedFeeds : [];

    if (typeof symbol === "string" && feeds.some(feed => isRecord(feed) && typeof feed.symbol === "string" && bare(feed.symbol) !== bare(symbol)))
        issues[`${path}.script_version_id`] = "This version requests a different symbol; an alert can only read its own symbol.";

    return issues;
}

/** Validate immutable version manifests only for an authored condition, never a settings-only PATCH. */
export function scriptConditionErrors(condition: Readonly<Record<string, unknown>>, versions: ReadonlyMap<string, ScriptVersion>) {
    const nodes = scriptNodesOf(condition.nodes);

    const slotsByNode = new Map<string, ReadonlyArray<string>>();

    const errors: Record<string, string> = {};

    const dependencies = (script: Readonly<Record<string, unknown>>) => Object.values(recordOf(script.series_inputs))
        .flatMap(binding => isRecord(binding) && binding.kind === "script_output" && typeof binding.node_key === "string" ? [binding.node_key] : []);

    const edges = new Map<string, ReadonlyArray<string>>();

    for (const [index, node] of nodes.entries()) {
        const version = versionOf(node, versions);

        const path = `condition.nodes.${index}`;

        const { node_key: key } = node;

        const manifest = compiledManifestOf(version);

        Object.assign(errors, scriptBindings(node, version, slotsByNode, path, condition.symbol));

        if (typeof key !== "string" || !key || key === "root" || edges.has(key)) {
            errors[`${path}.node_key`] = "Choose a unique, nonempty node key other than root.";

            continue;
        }

        edges.set(key, dependencies(node));

        slotsByNode.set(key, plotIdsOf(manifest));
    }

    const root = versionOf(condition, versions);

    Object.assign(errors, scriptBindings(condition, root, slotsByNode, "condition", condition.symbol));

    if (compiledManifestOf(root) && Array.isArray(condition.alert_ids)) {
        const stale = condition.alert_ids.filter(id => typeof id === "string" && !root?.alert_ids.includes(id));

        if (stale.length) errors["condition.alert_ids"] = `Remove alert IDs not declared by this version: ${stale.join(", ")}.`;
    }

    const reachable = new Set<string>();

    const pending = dependencies(condition);

    while (pending.length) {
        const key = pending.pop();

        if (key === undefined || reachable.has(key)) continue;

        reachable.add(key);

        pending.push(...(edges.get(key) ?? []));
    }

    const unused = [...edges.keys()].filter(key => !reachable.has(key));

    if (unused.length) errors["condition.nodes"] = `Connect or remove unused nodes: ${unused.join(", ")}.`;

    return errors;
}

/** A declared / template input's bounds or options in words ("1–200", "≥ 2", "up, down"); "" without. */
export function inputRangeText(input: { max?: number; min?: number; options?: ReadonlyArray<number | string> }) {
    if (input.options && input.options.length > 0) return input.options.join(", ");

    if (input.min !== undefined && input.max !== undefined) return `${input.min}–${input.max}`;

    if (input.min !== undefined) return `≥ ${input.min}`;

    return input.max === undefined ? "" : `≤ ${input.max}`;
}

/** A default value as text (strings quoted only when empty). */
export function defaultText(value: JsonValue | undefined) {
    if (value === undefined) return "—";

    if (typeof value === "string") return value === "" ? "\"\"" : value;

    return JSON.stringify(value);
}

/**
 * The alert ids a 409 of `deleteScript` names in its `detail` ("The script is used by alerts alt_1, alt_2 and more"):
 * the contract has no structured list (nor a `listAlerts` filter by script), so the ids are read from the words.
 */
export function alertIdsInDetail(detail: string): Array<string> {
    return [...new Set(detail.match(/\balt_[\w-]+/g) ?? [])];
}

/** The versions newest first (the API lists them oldest first). */
export function versionsNewestFirst(versions: ReadonlyArray<ScriptVersion>) {
    return [...versions].sort((a, b) => b.version - a.version);
}

/** Diagnostics by 1-based line (a line outside the source still keeps its entry). */
export function diagnosticsByLine(diagnostics: ReadonlyArray<ScriptDiagnostic>) {
    const lines = new Map<number, Array<ScriptDiagnostic>>();

    for (const diagnostic of diagnostics) lines.set(diagnostic.line, [...(lines.get(diagnostic.line) ?? []), diagnostic]);

    return lines;
}

/** A version's diagnostics in one line ("2 errors, 1 warning" / "No diagnostics"). */
export function diagnosticsSummary(diagnostics: ReadonlyArray<Pick<ScriptDiagnostic, "severity">>) {
    const errors = diagnostics.filter(item => item.severity === "error").length;

    const warnings = diagnostics.length - errors;

    const parts = [errors > 0 ? `${errors} error${errors === 1 ? "" : "s"}` : null, warnings > 0 ? `${warnings} warning${warnings === 1 ? "" : "s"}` : null].filter(Boolean);

    return parts.length > 0 ? parts.join(", ") : "No diagnostics";
}

/** `AlertTemplate.fidelity` in one line (the spec's meaning). */
export const FIDELITY_MEANING: Record<AlertTemplate["fidelity"], string> = {
    exact: "Its state restores from a snapshot after a restart.",
    lossy: "It warms up from history again after a restart (the crossover templates).",
};
