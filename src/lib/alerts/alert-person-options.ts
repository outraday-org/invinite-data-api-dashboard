import type { AlertSubjectEntry } from "./subject-selection-state";

/**
 * The person picker's pure half (invinite alert-surface-parity Task 4): `insider_trade.owners` and
 * `holder_change.managers` store CIKs, and a person picks a NAME among the selected issuers' filers — the reporting
 * owners of an issuer's newest insider trades (`GET /v1/insider-trades?company=`), or the 13F managers holding it
 * (`GET /v1/holders?symbol=&source=13f`). No name mode: `/v1/people` carries no CIK and no insider role.
 */

export type AlertPersonField = "managers" | "owners";

export type AlertPersonOption = {
    /** A bare CIK (digits, no leading zeros): what the field stores. */
    readonly cik: string;
    readonly name: string;
    /** The role / title of an insider, the position value of a manager; null = none known. */
    readonly detail: null | string;
};

export type AlertPersonFold = {
    readonly people: ReadonlyArray<AlertPersonOption>;
    /** At least one issuer had more rows than the cap the fold reads. */
    readonly capped: boolean;
};

/** The newest insider-trade rows read per issuer (one page: the API's maximum `limit`). */
export const INSIDER_TRADES_CAP = 200;

/** The largest 13F positions read per issuer (one page: the API's maximum `limit`). */
export const MANAGERS_CAP = 1000;

/** A CIK as the alert filters compare it: digits, no leading zeros. */
export const bareCik = (cik: string): string => cik.trim().replace(/^0+/u, "") || "0";

/** How a CIK no loaded row names is shown: "CIK 1214156". */
export const formattedCik = (cik: string): string => `CIK ${bareCik(cik)}`;

/** The stored CIKs of the field's text (`, ` / new lines / spaces between them, as `alert-form.ts` splits a list). */
export const storedCiksOf = (text: string): Array<string> => [
    ...new Set(text.split(/[\s,]+/u).filter(Boolean)),
];

/** The issuers the picker asks about: every resolved subject, by CIK where it has one (else its symbol). */
export function personIssuersOf(
    entries: ReadonlyArray<AlertSubjectEntry>,
    field: AlertPersonField,
): Array<string> {
    const issuers = entries.flatMap((entry) => {
        const subject = entry.subject;

        if (!subject) return [];

        // A fund's holders are found by its ticker / fund key, a company's insiders by its CIK.
        const identifier = field === "managers"
            ? subject.symbol ?? subject.cik
            : subject.cik ?? subject.symbol;

        return identifier ? [identifier] : [];
    });

    return [...new Set(issuers)].sort();
}

type InsiderTradeRow = {
    readonly owner_cik?: null | string;
    readonly reporting_person_name: string;
    readonly reporting_person_is_director: boolean;
    readonly reporting_person_is_officer: boolean;
    readonly reporting_person_is_ten_percent_owner: boolean;
    readonly reporting_person_officer_title?: null | string;
};

const roleOf = (row: InsiderTradeRow): null | string => {
    const roles = [
        row.reporting_person_is_officer ? (row.reporting_person_officer_title?.trim() || "Officer") : null,
        row.reporting_person_is_director ? "Director" : null,
        row.reporting_person_is_ten_percent_owner ? "10% owner" : null,
    ].filter((role): role is string => role !== null);

    return roles.length > 0 ? roles.join(" · ") : null;
};

/** The distinct reporting owners of insider-trade rows (newest first: the first row of an owner names it). */
export function ownersOfTrades(rows: ReadonlyArray<InsiderTradeRow>): Array<AlertPersonOption> {
    const people = new Map<string, AlertPersonOption>();

    for (const row of rows) {
        if (!row.owner_cik) continue;

        const cik = bareCik(row.owner_cik);

        if (!people.has(cik))
            people.set(cik, { cik, detail: roleOf(row), name: row.reporting_person_name });
    }

    return [...people.values()];
}

/** A holder row as the fold reads it; `source` is a string so a later contract's `13dg` rows type-check too. */
type HolderRow = {
    readonly source: string;
    readonly holder: { readonly cik: null | string; readonly name: null | string };
    readonly value_usd?: null | number;
};

/** Only a 13F manager is what `holder_change` matches; a 13D/G filer or a fund is not one. */
export const isThirteenFHolder = (row: HolderRow): boolean => row.source === "13f";

const usdCompact = new Intl.NumberFormat("en-US", {
    currency: "USD",
    maximumFractionDigits: 1,
    notation: "compact",
    style: "currency",
});

/** The distinct 13F managers of holder rows, with the value of their position. */
export function managersOfHolders(rows: ReadonlyArray<HolderRow>): Array<AlertPersonOption> {
    const people = new Map<string, AlertPersonOption>();

    for (const row of rows) {
        if (!isThirteenFHolder(row) || !row.holder.cik) continue;

        const cik = bareCik(row.holder.cik);

        if (people.has(cik)) continue;

        people.set(cik, {
            cik,
            detail: typeof row.value_usd === "number" ? `${usdCompact.format(row.value_usd)} position` : null,
            name: row.holder.name ?? formattedCik(cik),
        });
    }

    return [...people.values()];
}

/** The issuers' people in one list, the first issuer's naming kept, sorted by name. */
export function mergePeople(lists: ReadonlyArray<ReadonlyArray<AlertPersonOption>>): Array<AlertPersonOption> {
    const people = new Map<string, AlertPersonOption>();

    for (const list of lists)
        for (const person of list) if (!people.has(person.cik)) people.set(person.cik, person);

    return [...people.values()].sort((left, right) => left.name.localeCompare(right.name));
}
