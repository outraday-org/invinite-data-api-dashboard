import { Link } from "@tanstack/react-router";

import type { V2Ipo } from "@/lib/api/types";

import { SecReadinessNotice } from "@/components/sec/sec-readiness-notice";
import { Button } from "@/components/ui/button";
import { Notice } from "@/components/ui/notice";
import { Section } from "@/components/ui/section";
import { ApiRequestError } from "@/lib/api/errors";
import { useIpo, useV2IposInfinite } from "@/lib/api/queries";
import { isV2GenuineEmpty } from "@/lib/sec/readiness";

import { IpoStatementsAction, IpoStatementsDialog } from "./ipo-statements";

const OFFERINGS_PAGE = 50;

/**
 * `/v1/ipos?company=<cik>` answers 404 `not_covered` for a filer without any instrument (a pre-IPO issuer): the API
 * resolves `company=` through `/v1/instruments` only. That is no "unknown to the SEC store" state.
 */
function isUnlistedFilerRefusal(error: unknown) {
    return error instanceof ApiRequestError && error.status === 404 && error.code === "not_covered";
}

const normalizedCik = (value: null | string | undefined) =>
    value && /^\d{1,10}$/.test(value) && Number(value) > 0 ? String(Number(value)) : null;

/** Require every stated issuer identity to agree; a matching company never lends a sibling CIK its statements. */
function isIssuerOffering(ipo: V2Ipo, cik: string) {
    const identities = [ipo.company?.cik, ipo.sources.registration?.cik].filter(value => value != null);

    return identities.length > 0 && identities.every(value => normalizedCik(value) === cik);
}

/** One bounded issuer-scoped metadata read, independent of filing filters and lifecycle classification. */
export function SecIpoStatements({ cik, onSelect, selectedId }: { cik: string; onSelect: (id: string | undefined) => void; selectedId?: string }) {
    const issuerCik = normalizedCik(cik);

    const query = useV2IposInfinite({ company: issuerCik ?? "", limit: OFFERINGS_PAGE }, { automaticRefresh: false, enabled: issuerCik !== null });

    const pages = query.data?.pages ?? [];

    const allRows = pages.flatMap(page => page.data);

    const offerings = allRows.filter(ipo => issuerCik !== null && isIssuerOffering(ipo, issuerCik));

    // Resolve the selection from this CIK's current metadata, never from retained dialog state or a previous issuer.
    const listed = offerings.find(ipo => ipo.ipo_id === selectedId) ?? null;

    // An IPO with several registrations is one entry: a saved link may still carry an id it had before. The API
    // answers it with the offering under its current id, so only a selection the list lacks costs this read.
    const lookedUp = useIpo(selectedId && !listed && !query.isLoading ? selectedId : "");

    const selected = listed ?? offerings.find(ipo => ipo.ipo_id === lookedUp.data?.ipo_id) ?? null;

    // 404 = no offering under that id, stated below; any other refusal leaves that unknown and is shown as it is.
    const lookupFailure = lookedUp.error && !(lookedUp.error instanceof ApiRequestError && lookedUp.error.status === 404)
        ? lookedUp.error
        : null;

    const mismatched = offerings.length !== allRows.length;

    if (!query.isLoading && !query.error && !query.hasNextPage && !mismatched && offerings.length === 0
        && pages.length > 0 && pages.every(page => isV2GenuineEmpty(page.meta.coverage))) return null;

    return (
        <Section description="As-filed registration statements, by IPO offering. Select an offering to load its financials." title="IPO statements">
            {query.isLoading && <p role="status">Loading IPO offerings…</p>}
            {pages.map((page, index) => <SecReadinessNotice coverage={page.meta.coverage} key={index} titles={{ pending: "IPO offering metadata is not ready yet." }} />)}
            {query.error
                ? isUnlistedFilerRefusal(query.error)
                    ? (
                            <Notice title="This filer's IPO offerings can't be looked up by CIK yet">
                                {"The Data API's "}
                                <code className="font-mono text-xs">company=</code>
                                {" filter of /v1/ipos resolves only filers with a listed instrument, and this filer has none. Open the offering from the "}
                                <Link className="underline underline-offset-4" to="/ipo-calendar">IPO calendar</Link>
                                {" to see its registration statements."}
                            </Notice>
                        )
                    : <SecReadinessNotice error={query.error} title="Failed to load IPO offerings" />
                : null}
            {mismatched && <Notice title="Some offerings could not be matched to this SEC filer." />}
            <ul className="flex flex-col gap-3">
                {offerings.map(ipo => (
                    <li className="flex flex-wrap items-center justify-between gap-2" key={ipo.ipo_id}>
                        <div className="min-w-0">
                            <div className="font-medium">{ipo.sources.registration ? `${ipo.sources.registration.form_family} · ${ipo.sources.registration.track_key}` : ipo.issuer_name}</div>
                            <div className="break-all text-xs text-muted-foreground">{ipo.ipo_id}</div>
                        </div>
                        <IpoStatementsAction ipo={ipo} onOpen={offering => onSelect(offering.ipo_id)} />
                    </li>
                ))}
            </ul>
            {query.hasNextPage && (
                <Button disabled={query.isFetchingNextPage} onClick={() => void query.fetchNextPage()} size="sm" variant="outline">
                    {query.isFetchingNextPage ? "Loading offerings…" : "More IPO offerings"}
                </Button>
            )}
            {lookupFailure && <SecReadinessNotice error={lookupFailure} title="Failed to load the selected offering" />}
            {selectedId && !selected && !lookupFailure && !query.isLoading && !lookedUp.isLoading && <Notice title="The selected offering is not in this filer's loaded IPO offerings." />}
            <IpoStatementsDialog ipo={selected} onClose={() => onSelect(undefined)} />
        </Section>
    );
}
