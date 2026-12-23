import type { JsonValue } from "./types";

import { docsUrl } from "../app-url";

/**
 * An API error that keeps the HTTP status. Every earnings server function throws it
 * (`throwApiError`), so the status-aware pages (audio, slides, documents, search, live
 * stream, a 404 on event / transcript / press release / metrics / diff / prosody / price
 * attribution — `price_attribution_unavailable` until the call is attributed) can render a
 * state per status instead of a toast.
 *
 * Server functions serialise a thrown Error with its own properties (TanStack Start /
 * seroval) but revive it as a plain `Error`, so `status`, `code` and `body` are own fields
 * and the client side recovers the class with `fromSerialized`.
 *
 * Two body shapes: the legacy `{ error, message, code? }` (still read) and the RFC 9457 problem of `/v1/*` (and `/health`, `/status*`)
 * `{ type, title, status, detail, code, param?, errors?, remedy, action, retryable, retry_after_ms?, omitted_count?,
 * request_id, docs_url }` — read as `error` = the problem `code`, `message` = `detail`, `requestId` = `request_id`; every
 * other member that is not listed here stays in `extensions` as sent.
 */
export type ApiErrorExtensions = Record<string, JsonValue>;

/** The next step a problem names. A value this build does not know reads as `stop`, as the contract asks. */
export type ApiErrorAction = "ask" | "authenticate" | "discover" | "edit" | "stop" | "wait";

const ACTIONS: ReadonlyArray<ApiErrorAction> = ["ask", "authenticate", "discover", "edit", "stop", "wait"];

/** A person an `ambiguous_name` 409 (a name that fits several insiders / politicians) offers to pick from. */
export type ApiErrorCandidate = { detail: null | string; id: string; name: string };

export type ApiErrorBody = {
    action?: ApiErrorAction;
    /** `ambiguous_name` 409: up to 10 people the name fits. */
    candidates?: Array<ApiErrorCandidate>;
    /** The SEC store's reason (`SecStoreError.code`, e.g. `search_provider_not_registered`); absent elsewhere. */
    code?: string;
    /** The documentation of the code; only ever a page of the Invinite docs (`safeDocsUrl`). */
    docsUrl?: string;
    error: string;
    /** A problem body's `errors[]`: every parameter problem of a 400 (`invalid_parameter` / `unknown_parameter`). */
    errors?: Array<ApiErrorParamProblem>;
    /** RFC 9457 extension members (e.g. `limit: "bulk_downloads_per_day"`, `reason: "export_expired"`). */
    extensions?: ApiErrorExtensions;
    message: string;
    /** How many parameter problems exist beyond the listed `errors`. */
    omittedCount?: number;
    /** A problem body's offending parameter (`invalid_parameter` / `unknown_parameter`). */
    param?: string;
    /** What to do next, one sentence. */
    remedy?: string;
    /** A problem body's `request_id` (= the response's `X-Request-Id`): quoted to support. */
    requestId?: string;
    /** The SEC store's typed readiness of a refused answer (403 excluded / 404 unknown / 424 failed / 503 not_ready). */
    readiness?: ApiErrorReadiness;
    /** How long to wait, on an `action: "wait"` that names a time. */
    retryAfterMs?: number;
    /** True only when the same read may be sent again unchanged. */
    retryable?: boolean;
};

/** One parameter problem; `reason` … `suggestion` exist since Data API 20.1. */
export type ApiErrorParamProblem = {
    code: string;
    detail: string;
    /** The constraint the value must meet (`{ enum: [...] }`, `{ maximum: 200 }`). */
    expected?: ApiErrorExtensions;
    /** The request part `path` points into. */
    in?: string;
    param: null | string;
    /** JSON Pointer of the parameter. */
    path?: string;
    reason?: string;
    remedy?: string;
    /** The one accepted value the sent one is a typo of; offered, never applied. */
    suggestion?: string;
};

export type ApiErrorReadiness = { reason: null | string; status: string };

export class ApiRequestError extends Error {
    body: ApiErrorBody;

    /** `body.candidates`: the people an `ambiguous_name` answer lists, else an empty list. */
    candidates: ReadonlyArray<ApiErrorCandidate>;

    code: string;

    /** RFC 9457 extension members on the problem body (e.g. `limit`), else an empty object. */
    extensions: Readonly<ApiErrorExtensions>;

    /** `body.code`: the reason behind the state (a problem's `code`), else null. */
    reason: null | string;

    /** `body.requestId`: the problem body's `request_id`, else null. */
    requestId: null | string;

    status: number;

    constructor(status: number, body: ApiErrorBody) {
        super(body.message);

        this.name = "ApiRequestError";

        this.status = status;

        this.code = body.error;

        this.extensions = body.extensions ?? {};

        this.candidates = body.candidates ?? [];

        this.reason = body.code ?? null;

        this.requestId = body.requestId ?? null;

        this.body = body;
    }
}

const STANDARD_PROBLEM_KEYS = new Set(["action", "candidates", "code", "detail", "docs_url", "errors", "instance", "omitted_count", "param", "remedy", "request_id", "retry_after_ms", "retryable", "status", "title", "type"]);

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);

const isExtensionValue = (value: unknown): value is JsonValue =>
    value === null || typeof value === "boolean" || typeof value === "number" || typeof value === "string"
    || (Array.isArray(value) ? value.every(isExtensionValue) : isRecord(value) && Object.values(value).every(isExtensionValue));

/** A problem's documentation link when it is a page of the Invinite docs; a link is rendered, so no other address passes. */
function safeDocsUrl(value: unknown): null | string {
    if (typeof value !== "string" || !URL.canParse(value)) return null;

    const url = new URL(value);

    const docs = new URL(docsUrl());

    return url.origin === docs.origin && url.pathname.startsWith(`${docs.pathname}/`) ? url.href : null;
}

/**
 * The next-step members of a problem, copied onto `body`: from the wire (`docs_url`, `retry_after_ms`, `omitted_count`)
 * or from a revived body (`docsUrl`, …). A member of another type is left out.
 */
function readNextStep(body: ApiErrorBody, record: Record<string, unknown>) {
    const { action, omittedCount = record.omitted_count, remedy, retryable, retryAfterMs = record.retry_after_ms } = record;

    if (typeof action === "string") body.action = ACTIONS.find(known => known === action) ?? "stop";

    if (typeof omittedCount === "number" && omittedCount > 0) body.omittedCount = omittedCount;

    if (typeof remedy === "string" && remedy !== "") body.remedy = remedy;

    if (typeof retryable === "boolean") body.retryable = retryable;

    if (typeof retryAfterMs === "number" && retryAfterMs >= 0) body.retryAfterMs = retryAfterMs;

    const docs = safeDocsUrl(record.docsUrl ?? record.docs_url);

    if (docs) body.docsUrl = docs;
}

function toExtensions(record: Record<string, unknown>, skipStandard: boolean): ApiErrorExtensions | undefined {
    const entries = Object.entries(record).filter(([key, value]) => (!skipStandard || !STANDARD_PROBLEM_KEYS.has(key)) && isExtensionValue(value)) as Array<[string, JsonValue]>;

    return entries.length > 0 ? Object.fromEntries(entries) : undefined;
}

/** An RFC 9457 problem (`/v1/*`): `title` + `detail` + `code`, no legacy `error` field. */
function isProblem(record: Record<string, unknown>) {
    return typeof record.error !== "string" && typeof record.code === "string" && typeof record.detail === "string" && typeof record.title === "string";
}

function toProblemBody(record: Record<string, unknown>): ApiErrorBody {
    const body: ApiErrorBody = { error: String(record.code), message: String(record.detail) };

    if (typeof record.param === "string") body.param = record.param;

    if (typeof record.request_id === "string") body.requestId = record.request_id;

    const errors = toParamProblems(record.errors);

    if (errors) body.errors = errors;

    const extensions = toExtensions(record, true);

    if (extensions) body.extensions = extensions;

    const candidates = toCandidates(record.candidates);

    if (candidates) body.candidates = candidates;

    readNextStep(body, record);

    return body;
}

function toCandidates(value: unknown): Array<ApiErrorCandidate> | null {
    if (!Array.isArray(value)) return null;

    const candidates = value.flatMap((item: unknown): Array<ApiErrorCandidate> => {
        if (typeof item !== "object" || item === null) return [];

        const { detail, id, name } = item as Record<string, unknown>;

        if (typeof id !== "string" || typeof name !== "string") return [];

        return [{ detail: typeof detail === "string" ? detail : null, id, name }];
    });

    return candidates.length > 0 ? candidates : null;
}

function toParamProblems(value: unknown): Array<ApiErrorParamProblem> | null {
    if (!Array.isArray(value)) return null;

    const problems = value.flatMap((item: unknown): Array<ApiErrorParamProblem> => {
        if (typeof item !== "object" || item === null) return [];

        const { code, detail, expected, param, ...rest } = item as Record<string, unknown>;

        if (typeof code !== "string" || typeof detail !== "string") return [];

        const problem: ApiErrorParamProblem = { code, detail, param: typeof param === "string" ? param : null };

        for (const member of ["in", "path", "reason", "remedy", "suggestion"] as const) {
            const text = rest[member];

            if (typeof text === "string") problem[member] = text;
        }

        const constraint = isRecord(expected) ? toExtensions(expected, false) : undefined;

        if (constraint) problem.expected = constraint;

        return [problem];
    });

    return problems.length > 0 ? problems : null;
}

function toErrorBody(value: unknown, status: number): ApiErrorBody {
    const record = typeof value === "object" && value !== null ? value as Record<string, unknown> : {};

    if (isProblem(record)) return toProblemBody(record);

    const error = typeof record.error === "string" ? record.error : `http_${status}`;

    const message = typeof record.message === "string" ? record.message : `Request failed with status ${status}`;

    const body: ApiErrorBody = { error, message };

    if (typeof record.code === "string") body.code = record.code;

    // A revived body (`fromSerialized`) keeps the problem's fields under their own names.
    if (typeof record.param === "string") body.param = record.param;

    if (typeof record.requestId === "string") body.requestId = record.requestId;

    if (isRecord(record.extensions)) {
        const extensions = toExtensions(record.extensions, false);

        if (extensions) body.extensions = extensions;
    }

    const errors = toParamProblems(record.errors);

    if (errors) body.errors = errors;

    const candidates = toCandidates(record.candidates);

    if (candidates) body.candidates = candidates;

    const readiness = toReadiness(record.readiness);

    if (readiness) body.readiness = readiness;

    readNextStep(body, record);

    return body;
}

function toReadiness(value: unknown): ApiErrorReadiness | null {
    if (typeof value !== "object" || value === null || !("status" in value) || typeof value.status !== "string") return null;

    const reason = "reason" in value && typeof value.reason === "string" ? value.reason : null;

    return { reason, status: value.status };
}

/** Throws an openapi-fetch `error` body as an `ApiRequestError` carrying the response status. */
export function throwApiError(error: unknown, response: Response): never {
    throw new ApiRequestError(response.status, toErrorBody(error, response.status));
}

/** The `ApiRequestError` behind a value that crossed the server-function boundary (`fromInputRefusal` included), else null. */
export function fromSerialized(value: unknown): ApiRequestError | null {
    if (value instanceof ApiRequestError) return value;

    if (typeof value !== "object" || value === null) return null;

    const record = value as Record<string, unknown>;

    if (typeof record.status !== "number" || typeof record.code !== "string") return fromInputRefusal(value);

    const body = toErrorBody(record.body, record.status);

    const message = typeof record.message === "string" && record.message.length > 0 ? record.message : body.message;

    return new ApiRequestError(record.status, { ...body, error: record.code, message });
}

/** The parameter an issue path names, as the API writes it (`["body", "condition", "symbols", 0]` → `condition.symbols[0]`). */
function issueParam(path: ReadonlyArray<unknown>): null | string {
    const parts = path[0] === "body" ? path.slice(1) : path;

    const param = parts.reduce<string>((text, part) => (typeof part === "number" ? `${text}[${part}]` : text ? `${text}.${String(part)}` : String(part)), "");

    return param || null;
}

/**
 * The refusal of a server function's own input check: it crosses the boundary as a plain `Error` whose message is the
 * JSON list of issues. Read as the 400 the API would answer, so a form marks its fields and nobody sees raw JSON. Null
 * for every other error.
 */
function fromInputRefusal(error: object): ApiRequestError | null {
    if (!(error instanceof Error) || !error.message.startsWith("[")) return null;

    let issues: unknown;

    try {
        issues = JSON.parse(error.message);
    }
    catch {
        return null;
    }

    if (!Array.isArray(issues) || issues.length === 0) return null;

    const errors = issues.flatMap((issue: unknown): Array<ApiErrorParamProblem> => {
        if (!isRecord(issue) || typeof issue.message !== "string" || !Array.isArray(issue.path)) return [];

        const param = issueParam(issue.path);

        return [{ code: "invalid_parameter", detail: param ? `${param}: ${issue.message}` : issue.message, param }];
    });

    if (errors.length !== issues.length) return null;

    return new ApiRequestError(400, {
        action: "edit",
        error: "invalid_parameter",
        errors,
        message: errors.length === 1 ? errors[0].detail : `${errors.length} values are not valid; nothing was sent to the API`,
        retryable: false,
    });
}

/** `.catch` handler of the status-aware hooks: rethrows as `ApiRequestError` when possible. */
export function rethrowApiError(error: unknown): never {
    throw fromSerialized(error) ?? error;
}

/** React Query `retry`: an API answer (4xx / 503 state) is final, transport errors retry twice. */
export function retryUnlessApiError(failureCount: number, error: unknown) {
    return !(error instanceof ApiRequestError) && failureCount < 2;
}

/** A part of the API that is switched off: 503 `unavailable` "… is not enabled". Asking again does not help. */
export function isNotEnabled(error: unknown): error is ApiRequestError {
    return error instanceof ApiRequestError && error.status === 503 && error.code === "unavailable" && /not enabled/i.test(error.message);
}

/**
 * A search statement that ran into the API's time limit: 503 `unavailable` "Search is temporarily unavailable" (with
 * `Retry-After: 5`). The first attempt warms the database, so a second one often answers. A search that is switched
 * off is a 503 `unavailable` too (`isNotEnabled`) and is no timeout.
 */
export function isSearchTimeout(error: unknown) {
    return error instanceof ApiRequestError && error.status === 503 && error.code === "unavailable" && !isNotEnabled(error);
}

/** The API's `Retry-After` of a timed-out search. */
export const SEARCH_RETRY_DELAY_MS = 5000;

/** React Query `retry` of a search: a timed-out search is asked ONCE more, any other API answer is final. */
export function retrySearchTimeoutOnce(failureCount: number, error: unknown) {
    return isSearchTimeout(error) ? failureCount < 1 : retryUnlessApiError(failureCount, error);
}

/**
 * REST plan gate: v1 `403 { error: "Forbidden" }`, v2 `403` problem `plan_required` (the WebSocket's code is
 * `forbidden_tier`).
 */
export function isTierError(error: unknown) {
    return error instanceof ApiRequestError && error.status === 403 && (error.code === "Forbidden" || error.code === "plan_required");
}

const withRemedy = (text: string, remedy: string | undefined) => (remedy && !text.includes(remedy) ? `${/[.!?]$/.test(text) ? text : `${text}.`} ${remedy}` : text);

/** One parameter problem in words: what is wrong, then what to do. */
export const paramProblemText = (problem: ApiErrorParamProblem) => withRemedy(problem.detail, problem.remedy);

/**
 * Every parameter problem of a refusal, for a form to place: `errors[]`, else the problem itself as one; a last entry
 * without a `param` says how many more the API left out.
 */
export function paramProblemsOf(error: ApiRequestError): Array<ApiErrorParamProblem> {
    const { errors, omittedCount, param, remedy } = error.body;

    if (!errors?.length) return [{ code: error.code, detail: error.message, param: param ?? null, ...(remedy ? { remedy } : {}) }];

    return omittedCount ? [...errors, { code: error.code, detail: omittedText(omittedCount), param: null }] : errors;
}

/** "2 more problems are not listed." */
export const omittedText = (count: number) => `${count} more ${count === 1 ? "problem is" : "problems are"} not listed.`;

/**
 * Whether to wait or to stop, in words; null when the remedy already says what to do (or an older API names no step).
 * An `internal` error is a `stop` for a program, but its remedy tells a person to try once more: nothing contradicts it.
 */
export function nextStepText({ body, code }: ApiRequestError): null | string {
    if (body.action === "wait") {
        if (body.retryAfterMs) return `Try again in ${Math.max(1, Math.ceil(body.retryAfterMs / 1000))} s.`;

        return body.remedy ? null : "Try again in a moment.";
    }

    if (code === "internal" && body.remedy) return null;

    return body.action === "stop" ? "Sending the same request again does not help." : null;
}

/**
 * An error's text for a toast: the message and what to do about it; a v2 problem (it states a request id) appends its
 * code and request id (` (<code>, request <id>)`); every other error is its message.
 */
export function errorDescription(error: Error) {
    if (!(error instanceof ApiRequestError)) return error.message;

    const text = withRemedy(error.message, error.body.remedy);

    return error.requestId ? `${text} (${error.code}, request ${error.requestId})` : text;
}

/**
 * The API does not know the subject (404: a CIK not in the SEC registry, an unknown person id): the page renders that
 * one notice, not the blocks that hang off the subject.
 */
export function isNotFound(error: unknown): error is ApiRequestError {
    return error instanceof ApiRequestError && error.status === 404;
}

/** No key, or a key the API refused (401): the key gate shows the onboarding card. */
export function isUnauthorized(error: unknown) {
    return error instanceof ApiRequestError && error.status === 401;
}
