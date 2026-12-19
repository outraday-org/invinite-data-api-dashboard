import type { ResolveAlertSubjectsInput } from "@/lib/api/alert-subjects-requests";
import type { V2FilerMatch, V2Instrument } from "@/lib/api/types";

import { rethrowApiError } from "@/lib/api/errors";
import {
    getInstruments,
    getV2Filers,
} from "@/lib/api/server-functions";
import { resolveAlertSubjects } from "@/lib/api/server-functions-alert-subjects";
import { rankInstruments } from "@/lib/instrument-search";

import type {
    AlertSubject,
    AlertSubjectContext,
    AlertSubjectIdentifier,
    AlertSubjectKind,
    AlertSubjectResolution,
} from "./subject-selection";

import { ALERT_TYPES } from "./labels";
import {
    alertSubjectIdentifierKey,
    isValidAlertSubjectIdentifier,
    normalizeAlertSubjectIdentifier,
} from "./subject-selection";
import { sameAlertSubject } from "./subject-selection-state";

export type AlertSubjectLookup = {
    invalidate?: (inputs: ReadonlyArray<AlertSubjectIdentifier>) => void;
    search: (
        query: string,
        kinds: ReadonlyArray<AlertSubjectKind>,
    ) => Promise<ReadonlyArray<AlertSubject>>;
    resolve: (
        input: AlertSubjectIdentifier,
        context: AlertSubjectContext,
        known?: AlertSubject,
        market?: string,
    ) => Promise<AlertSubjectResolution>;
};
export const explicitPerson = (entityType: null | string): boolean =>
    /^(?:person|individual|natural[_ -]?person)$/iu.test(
        entityType?.trim() ?? "",
    );
/** SEC entity_type is nullable/free text; unknown identities are not organizations by assumption. */
export const verifiedOrganization = (filer: {
    entity_type: null | string;
    sic?: null | string;
    listing?: unknown;
    fund?: unknown;
}): boolean =>
    !explicitPerson(filer.entity_type)
    && (/^(?:operating|investment)$/iu.test(filer.entity_type?.trim() ?? "")
        || (/^\d{4}$/u.test(filer.sic ?? "") && Number(filer.sic) > 0)
        || Boolean(filer.listing)
        || Boolean(filer.fund));
export const instrumentSubject = (instrument: V2Instrument): AlertSubject => ({
    cik: instrument.company?.cik ?? instrument.fund?.registrant_cik ?? null,
    coverage: "unknown",
    exchange: instrument.exchange,
    isActive: instrument.is_active,
    key: `instrument:${instrument.symbol}`,
    kind: instrument.type,
    logoUrl: instrument.logo_url,
    name: instrument.name,
    ownRegistrant:
        instrument.type === "stock"
        || Boolean(instrument.fund?.fund_key?.startsWith("cik:")),
    symbol: instrument.symbol,
});
export const filerSubject = (
    filer: Pick<V2FilerMatch, "cik" | "name">,
): AlertSubject => ({
    cik: filer.cik,
    coverage: "unknown",
    exchange: null,
    isActive: true,
    key: `filer:${filer.cik}`,
    kind: "filer",
    logoUrl: null,
    name: filer.name,
    ownRegistrant: true,
    symbol: null,
});
type ResolverBatch = {
    context: ResolveAlertSubjectsInput["context"];
    pending: Array<{
        input: AlertSubjectIdentifier;
        resolve: (answer: AlertSubjectResolution) => void;
        reject: (error: unknown) => void;
    }>;
};

/** API-only, per-editor/key cache. Same-tick exact checks share one bounded, credit-bearing batch. */
export function createAlertSubjectLookup(
    apiKey: string | undefined,
): AlertSubjectLookup {
    const identities = new Map<string, { inputKey: string; read: Promise<AlertSubjectResolution> }>();

    const searches = new Map<string, Promise<ReadonlyArray<AlertSubject>>>();

    const queued = new Map<string, ResolverBatch>();

    const flush = async (batchKey: string) => {
        const batch = queued.get(batchKey);

        queued.delete(batchKey);

        if (!batch) return;

        for (let offset = 0; offset < batch.pending.length; offset += 100) {
            const pending = batch.pending.slice(offset, offset + 100);

            try {
                const answer = await resolveAlertSubjects({
                    data: { apiKey, context: batch.context, inputs: pending.map(item => item.input) },
                }).catch(rethrowApiError);

                if (answer.data.length !== pending.length || answer.data.some((resolution, index) =>
                    alertSubjectIdentifierKey(resolution.input) !== alertSubjectIdentifierKey(pending[index].input)))
                    throw new Error("The API returned incomplete subject resolutions. Retry verification.");

                pending.forEach((item, index) => item.resolve(answer.data[index]));
            }
            catch (error) {
                pending.forEach(item => item.reject(error));
            }
        }
    };

    const resolve: AlertSubjectLookup["resolve"] = async (input, context, _known, market) => {
        if (!isValidAlertSubjectIdentifier(input)) return { input, status: "unknown", subjects: [] };

        const type = ALERT_TYPES.find(candidate => candidate === context.type);

        if (!type) throw new Error("This alert type has no subject resolution policy.");

        const normalized = normalizeAlertSubjectIdentifier(input);

        const requestContext: ResolveAlertSubjectsInput["context"] = {
            // The resolver's context has no `politician_trade`: its companies resolve under the insider policy (exchange-traded issuers).
            type: type === "politician_trade" ? "insider_trade" : type,
            ...(context.event ? { event: context.event } : {}),
            ...(context.volumeMode ? { volumeMode: context.volumeMode } : {}),
            ...(market ? { assetClass: market === "crypto" ? "crypto" : market === "commodity" ? "commodity" : "stock" } : {}),
        };

        const contextKey = JSON.stringify(requestContext);

        const inputKey = alertSubjectIdentifierKey(normalized);

        const cacheKey = `${contextKey}:${inputKey}`;

        let cached = identities.get(cacheKey);

        if (!cached) {
            const read = new Promise<AlertSubjectResolution>((resolvePending, reject) => {
                let batch = queued.get(contextKey);

                if (!batch) {
                    batch = { context: requestContext, pending: [] };

                    queued.set(contextKey, batch);

                    queueMicrotask(() => void flush(contextKey));
                }

                batch.pending.push({ input: normalized, reject, resolve: resolvePending });
            }).catch((error: unknown) => {
                if (identities.get(cacheKey)?.read === read) identities.delete(cacheKey);
                throw error;
            });

            cached = { inputKey, read };

            identities.set(cacheKey, cached);
        }

        const result = await cached.read;

        // Retain the user's original CIK/ticker spelling in the selection ledger and request serializer.
        return { ...result, input };
    };

    return {
        invalidate: (inputs) => {
            const keys = new Set(inputs.map(alertSubjectIdentifierKey));

            for (const [cacheKey, cached] of identities)
                if (keys.has(cached.inputKey)) identities.delete(cacheKey);

            // Search rows may have become delisted or lost coverage since the first lookup.
            searches.clear();
        },
        resolve,
        search: async (query, kinds) => {
            const text = query.trim();

            if (!text) return [];

            const key = `${[...kinds].sort().join(",")}:${text.toLowerCase()}`;

            let read = searches.get(key);

            if (!read) {
                read = (async () => {
                    if (/^\d+$/u.test(text)) {
                        const answer = await resolve({ kind: "cik", value: text }, { type: "filing" });

                        if (answer.status !== "found") return [];

                        return answer.subjects.flatMap(subject => [
                            ...(kinds.includes(subject.kind) ? [subject] : []),
                            ...(kinds.includes("filer") && subject.kind !== "filer" && subject.cik && subject.ownRegistrant
                                ? [{ ...subject, key: `filer:${subject.cik}`, kind: "filer" as const, symbol: null }]
                                : []),
                        ]);
                    }

                    const types = kinds.filter((kind): kind is V2Instrument["type"] =>
                        ["closed_end_fund", "etf", "etn", "stock"].includes(kind));

                    const spotMarket = kinds.length === 1 && (kinds[0] === "crypto" || kinds[0] === "commodity") ? kinds[0] : undefined;

                    const [instruments, filers, spots] = await Promise.all([
                        types.length ? getInstruments({ data: { apiKey, isActive: "all", limit: 20, query: text, type: types } }) : null,
                        kinds.includes("filer") && text.length >= 3
                            ? getV2Filers({ data: { apiKey, limit: 20, q: text } })
                            : null,
                        kinds.some(kind => kind === "crypto" || kind === "commodity") && isValidAlertSubjectIdentifier({ kind: "symbol", value: text })
                            ? Promise.all([
                                    resolve({ kind: "symbol", value: text }, { type: "price" }, undefined, spotMarket),
                                    ...(!spotMarket && kinds.includes("commodity") ? [resolve({ kind: "symbol", value: text }, { type: "price" }, undefined, "commodity")] : []),
                                ])
                            : [],
                    ]);

                    const results = [
                        ...rankInstruments(text, instruments?.data ?? []).map(instrumentSubject),
                        ...(filers?.data ?? []).filter(verifiedOrganization).map(filerSubject),
                        ...spots.flatMap(spot => spot.status === "found" ? spot.subjects.filter(subject => kinds.includes(subject.kind)) : []),
                    ];

                    return results.reduce<Array<AlertSubject>>((unique, subject) => {
                        if (!unique.some(previous => sameAlertSubject(previous, subject))) unique.push(subject);

                        return unique;
                    }, []);
                })().catch((error: unknown) => {
                    searches.delete(key);
                    throw error;
                });

                searches.set(key, read);
            }

            return read;
        },
    };
}
