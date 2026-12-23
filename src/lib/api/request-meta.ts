import { replaceEqualDeep } from "@tanstack/react-query";

import type { Operation, OperationId, OperationTier } from "./operations.gen";
import type { JsonValue, V2Plan } from "./types";

import { OPERATION_IDS_BY_ROUTE, OPERATIONS, PLAN_ORDER } from "./operations.gen";

/**
 * One Data API request behind a view, as the SERVER sent it (`client.server.ts` records it, the global function
 * middleware of `start.ts` carries it to the browser, the query cache keeps it beside the answer). Never a header:
 * the key cannot reach it. A write (alerts task 2) carries its JSON `body`, redacted on the server
 * (`redactSecrets`) before it is recorded.
 */
export type RequestMeta = {
    body?: JsonValue;
    /** What the answer debited (`X-Credits-Charged`); null = not stated. The base cost is the operation's. */
    credits: null | number;
    method: "DELETE" | "GET" | "PATCH" | "POST";
    /** `"unknown"` for a route the generated table does not know (a newer API than the pinned spec). */
    operationId: string;
    /** The concrete path sent (`/v1/instruments/AAPL`). */
    path: string;
    query: Record<string, Array<string> | string>;
    requestId: null | string;
    status: null | number;
};

const METHODS: ReadonlyArray<RequestMeta["method"]> = ["DELETE", "GET", "PATCH", "POST"];

const toMethod = (method: string): RequestMeta["method"] => {
    const upper = method.toUpperCase();

    return (METHODS as ReadonlyArray<string>).includes(upper) ? upper as RequestMeta["method"] : "GET";
};

/** The generated operation of an id; null for an unknown one. */
export function operationOf(operationId: string): null | Operation {
    return Object.hasOwn(OPERATIONS, operationId) ? OPERATIONS[operationId as keyof typeof OPERATIONS] : null;
}

/** What a redacted value reads as. */
export const REDACTED = "[redacted]";

// Keys whose value is a secret wherever they appear (a webhook's signing secret, an auth header, a token, the one-time
// code of an approval link).
const SECRET_KEY = /challenge|secret|authorization|password|passphrase|token|api[_-]?key|signing[_-]?key|private[_-]?key/i;

// A key naming WHEN something about a secret happens (`previous_secret_expires_at`): a timestamp, never the secret.
const TIMESTAMP_KEY = /_at$/i;

/**
 * A request body or answer with every secret replaced by `REDACTED` (pure; the inspector's rule): a value under a key
 * that names a secret (`secret`, `authorization`, `password`, `token`, `api_key`, `signing_key`, …) and every value of
 * a `headers` object (a webhook's custom header values) — at any depth. A `null` stays `null` (there is nothing to
 * hide) and a timestamp key (`…_at`, e.g. `previous_secret_expires_at`) is shown as answered. Nothing else changes.
 */
export function redactSecrets(value: JsonValue): JsonValue {
    if (Array.isArray(value)) return value.map(redactSecrets);

    if (value === null || typeof value !== "object") return value;

    return Object.fromEntries(Object.entries(value).map(([key, item]): [string, JsonValue] => {
        if (SECRET_KEY.test(key) && !TIMESTAMP_KEY.test(key)) return [key, item === null ? null : REDACTED];

        if (key.toLowerCase() === "headers" && item !== null && typeof item === "object" && !Array.isArray(item)) {
            return [key, Object.fromEntries(Object.keys(item).map(name => [name, REDACTED]))];
        }

        return [key, redactSecrets(item)];
    }));
}

/**
 * Answer fields that are secret for ONE operation only (redacted by operation id, not by key name): a bulk download's
 * `url` is a signed link that grants the file for 15 minutes, while `url` elsewhere (a webhook, a filing's public
 * document) is a harmless public value.
 */
export const SECRET_ANSWER_FIELDS: Readonly<Partial<Record<string, ReadonlyArray<string>>>> = {
    getBulkExportDownload: ["url"],
    getBulkFileDownload: ["url"],
};

/**
 * An answer as the request panel may show it (pure): `redactSecrets`, then the top-level fields the operation marks
 * secret (`SECRET_ANSWER_FIELDS`) replaced by `REDACTED` (a `null` stays `null`). The panel, its "Copy" and its
 * "Download as JSON" all read this copy.
 */
export function redactAnswerFor(operationId: string, answer: JsonValue): JsonValue {
    const redacted = redactSecrets(answer);

    const fields = SECRET_ANSWER_FIELDS[operationId];

    if (!fields || redacted === null || typeof redacted !== "object" || Array.isArray(redacted)) return redacted;

    return Object.fromEntries(Object.entries(redacted).map(([key, item]): [string, JsonValue] => [key, fields.includes(key) && item !== null ? REDACTED : item]));
}

/** The descriptor of a sent request (server side; pure). A write's JSON `body` is recorded redacted. */
export function requestMetaOf(input: {
    body?: JsonValue;
    headers?: Headers;
    method: string;
    schemaPath: string;
    status?: number;
    url: string;
}): RequestMeta {
    const url = new URL(input.url);

    const method = toMethod(input.method);

    const query: RequestMeta["query"] = {};

    for (const [key, value] of url.searchParams) {
        if (Object.hasOwn(query, key)) {
            const previous = query[key];

            query[key] = [...(Array.isArray(previous) ? previous : [previous]), value];
        }
        else {
            query[key] = value;
        }
    }

    const charged = input.headers?.get("x-credits-charged");

    return {
        ...(input.body === undefined ? {} : { body: redactSecrets(input.body) }),
        credits: charged != null && charged !== "" && Number.isFinite(Number(charged)) ? Number(charged) : null,
        method,
        operationId: OPERATION_IDS_BY_ROUTE[`${method} ${input.schemaPath}`] ?? "unknown",
        path: url.pathname,
        query,
        requestId: input.headers?.get("x-request-id") ?? null,
        status: input.status ?? null,
    };
}

/** A value received from the server function boundary that is a descriptor (never trusted blindly). */
export function isRequestMeta(value: unknown): value is RequestMeta {
    if (!value || typeof value !== "object") return false;

    const candidate = value as Partial<RequestMeta>;

    return typeof candidate.operationId === "string" && typeof candidate.path === "string"
        && typeof candidate.method === "string" && !!candidate.query && typeof candidate.query === "object";
}

// The browser's registry: the requests of each answer (or thrown error), keyed by the object the query cache holds.
const filed = new WeakMap<object, ReadonlyArray<RequestMeta>>();

const isObject = (value: unknown): value is object => typeof value === "object" && value !== null;

/** Files the requests a server function made under its answer / error (the function middleware's client half). */
export function fileRequests(target: unknown, requests: unknown) {
    if (!isObject(target) || !Array.isArray(requests)) return;

    const valid = requests.filter(isRequestMeta);

    if (valid.length > 0) filed.set(target, valid);
}

/** The requests behind an answer (one page of a list), an error, or nothing. */
export function requestsOf(target: unknown): ReadonlyArray<RequestMeta> {
    return isObject(target) ? filed.get(target) ?? [] : [];
}

const pagesOf = (value: unknown): null | ReadonlyArray<unknown> => {
    if (!isObject(value) || !("pages" in value)) return null;

    const { pages } = value as { pages: unknown };

    return Array.isArray(pages) ? pages : null;
};

/**
 * The query client's `structuralSharing`: React Query's own `replaceEqualDeep`, then the requests of the new answer
 * (or of each new page) are carried onto the object the cache keeps (a changed answer is a copy).
 */
export function shareWithRequests(previous: unknown, next: unknown): unknown {
    const shared = replaceEqualDeep(previous, next);

    const carry = (to: unknown, from: unknown) => {
        const requests = requestsOf(from);

        if (isObject(to) && requests.length > 0) filed.set(to, requests);
    };

    carry(shared, next);

    const nextPages = pagesOf(next);

    const sharedPages = pagesOf(shared);

    if (nextPages && sharedPages) nextPages.forEach((page, index) => carry(sharedPages[index], page));

    return shared;
}

/** The query string as sent (keys in order, a repeated key repeated). */
export function queryString(query: RequestMeta["query"]): string {
    const params = new URLSearchParams();

    for (const [key, value] of Object.entries(query)) {
        for (const item of Array.isArray(value) ? value : [value]) params.append(key, item);
    }

    const text = params.toString();

    return text ? `?${text}` : "";
}

/** The full URL of a request on the given API base URL. */
export function requestUrl(baseUrl: string, meta: Pick<RequestMeta, "path" | "query">): string {
    return `${baseUrl.replace(/\/+$/, "")}${meta.path}${queryString(meta.query)}`;
}

/** A word the shell reads as itself (the CLI's `shellWord`): plain, else single-quoted. */
export function shellWord(text: string): string {
    if (/^[\w.,:/@+=-]+$/.test(text)) return text;

    return `'${text.replaceAll("'", "'\\''")}'`;
}

/**
 * The copyable `curl` of a request. The key is ALWAYS the shell variable `$INVINITE_API_KEY`, never a stored value.
 */
export function curlOf(baseUrl: string, meta: RequestMeta): string {
    const parts = ["curl", "-sS"];

    if (meta.method !== "GET") parts.push("-X", meta.method);

    parts.push("-H", "\"Authorization: Bearer $INVINITE_API_KEY\"");

    if (meta.body !== undefined) parts.push("-H", "'Content-Type: application/json'", "--data", shellWord(JSON.stringify(meta.body)));

    parts.push(shellWord(requestUrl(baseUrl, meta)));

    return parts.join(" ");
}

/**
 * The path parameters of a concrete path under its template (`/v1/funds/{fund}` + `/v1/funds/SPY` → `{ fund: "SPY" }`).
 * A colon verb after a parameter (`/v1/webhooks/{id}:rotate-secret`) is cut off its value.
 */
export function pathParamsOf(template: string, path: string): Record<string, string> {
    const names = template.split("/");

    const values = path.split("/");

    const params: Record<string, string> = {};

    if (names.length !== values.length) return params;

    names.forEach((name, index) => {
        const match = /^\{([^}]+)\}(.*)$/.exec(name);

        if (!match) return;

        const [, param, suffix] = match;

        const value = values[index];

        if (suffix && !value.endsWith(suffix)) return;

        params[param] = decodeURIComponent(suffix ? value.slice(0, -suffix.length) : value);
    });

    return params;
}

/** A parameter's CLI flag (`invd`'s `flagName`): `filed_at.gte` → `--filed-at-gte`. */
export const cliFlag = (parameter: string) => `--${parameter.replace(/[_.]/g, "-").toLowerCase()}`;

/**
 * The `invd` line of a request (`x-cli`: group, action, positional parameter; every other parameter as its long flag; a
 * command over several operations names this one with its selector flags, `invd financials AAPL --basis … --view …`).
 * Null when the operation has no command or is not known. Never `--yes`: it is no consent (`cliNoteOf`).
 */
export function cliOf(meta: RequestMeta): null | string {
    const operation = operationOf(meta.operationId);

    if (!operation?.cli) return null;

    const { action, group, positional, select } = operation.cli;

    const values: Record<string, Array<string> | string> = { ...pathParamsOf(operation.path, meta.path), ...meta.query };

    const words = ["invd", group];

    if (action) words.push(action);

    const asText = (value: Array<string> | string) => (Array.isArray(value) ? value.join(",") : value);

    if (positional && Object.hasOwn(values, positional)) words.push(shellWord(asText(values[positional])));

    for (const [flag, value] of Object.entries(select ?? {})) words.push(`--${flag}`, shellWord(value));

    for (const [name, value] of Object.entries(values)) {
        if (name === positional) continue;

        const flag = cliFlag(name);

        if (operation.sdk?.params[name]?.kind === "boolean" && (value === "true" || value === "false")) {
            words.push(value === "true" ? flag : `--no-${flag.slice(2)}`);

            continue;
        }

        // A path parameter that is not the positional one has no flag spelling; the CLI asks for it as a flag of its name.
        words.push(flag, shellWord(asText(value)));
    }

    if (meta.body !== undefined) words.push("--body", shellWord(JSON.stringify(meta.body)));

    return words.join(" ");
}

/** Writes `invd` runs only after a person at a terminal said yes: deletes, a secret rotation, test events. */
const CLI_IN_PERSON: ReadonlySet<string> = new Set(["rotateWebhookSecret", "testAlert", "testWebhook"]);

/** Whether a batch body deletes something (`items[].op`): the one delete that is no `DELETE`. */
function deletesInBatch(body: JsonValue | undefined): boolean {
    if (body === undefined || body === null || typeof body !== "object" || Array.isArray(body) || !Array.isArray(body.items)) return false;

    return body.items.some(item => item !== null && typeof item === "object" && !Array.isArray(item) && item.op === "delete");
}

/** What to know before running a request's `invd` line; null for a command that just runs. */
export function cliNoteOf(meta: RequestMeta): null | string {
    if (cliOf(meta) === null) return null;

    const inPerson = meta.method === "DELETE" || CLI_IN_PERSON.has(meta.operationId) || (meta.operationId === "batchAlerts" && deletesInBatch(meta.body));

    return inPerson ? "This command asks you to confirm at a terminal. It does not run in a pipe, in CI or with --no-input, and no flag answers for you. Add --dry-run to preview it." : null;
}

/** An account's plan as `/v1/me` names it. PAYG uses the Lite tier. */
export type Plan = V2Plan;

type AccessOperation = Pick<Operation, "tier"> & { freeTrial?: boolean };

/** A licensing route (Fastify patterns and stream channels) as its OpenAPI path. */
function openApiPathOf(route: string): string {
    return route
        .replace(/\/:(\w+)\([^()]*\)::([a-z-]+)$/u, "/{$1}:$2")
        .replace(/\/([a-z][a-z0-9-]*)::([a-z][a-z-]*)$/u, "/$1:$2")
        .replace(/\/:(\w+)/gu, "/{$1}");
}

const freeTrialByPath = new Map<string, Set<boolean>>();

const hasExplicitFreeTrial = Object.values(OPERATIONS).some(operation => "freeTrial" in operation);

for (const operation of Object.values<AccessOperation & Pick<Operation, "path" | "sdk">>(OPERATIONS)) {
    const { freeTrial } = operation;

    const decisions = freeTrialByPath.get(operation.path) ?? new Set<boolean>();

    decisions.add(freeTrial ?? (operation.tier !== "enterprise" && operation.path !== "/v1/events/{event_id}/live-audio" && operation.sdk?.className !== "WebhooksApi"));

    freeTrialByPath.set(operation.path, decisions);
}

/** The trial-marked contract does not publish the operation-specific legacy PAYG floors. */
export const canInferRouteEligibility = (plan: Plan): boolean => plan !== "payg" || !hasExplicitFreeTrial;

/** Nominal eligibility only; the API still decides availability, licensing and billing on every request. */
function reachesTier(plan: Plan, tier: null | OperationTier): boolean {
    if (!tier) return true;

    const rank = plan === "free" ? "pro" : plan === "payg" ? "lite" : plan;

    return PLAN_ORDER.indexOf(rank) >= PLAN_ORDER.indexOf(tier);
}

/** Method-aware endpoint decision from the operation's own marker. */
export function operationPlanReaches(plan: Plan, operationId: OperationId): boolean | null {
    const operation: AccessOperation & Pick<Operation, "path"> = OPERATIONS[operationId];

    const { freeTrial } = operation;

    if (plan === "free" && freeTrial !== undefined) return operation.tier === null || freeTrial;

    return planReaches(plan, operation.tier, operation.path);
}

/**
 * Licensing rows have only a path (not a method): never infer Free access for unknown or mixed paths from
 * the candidate's catalog. Prefer `operationPlanReaches` wherever the operation is known.
 */
export function planReaches(plan: Plan, tier: null | OperationTier, path: string): boolean | null {
    if (tier === null) return true;

    if (/^\/v1\/stream(?:#|$)/u.test(path)) return plan !== "free" && reachesTier(plan, tier);

    if (!canInferRouteEligibility(plan)) return null;

    if (plan !== "free") return reachesTier(plan, tier);

    const freeTrial = freeTrialByPath.get(openApiPathOf(path));

    if (!freeTrial) return !hasExplicitFreeTrial && reachesTier(plan, tier);

    return freeTrial.size === 1 && freeTrial.has(true) && reachesTier(plan, tier);
}
