import { Link } from "@tanstack/react-router";
import { ArrowRightIcon } from "lucide-react";

import type { V2InsiderDetail } from "@/lib/api/types";

import { insiderIdParam } from "@/components/people/trader-link";
import { useInsider } from "@/lib/api/people-trades-queries";

/** The banner (pure): this filer is an insider, their profile is one click away. */
export function InsiderProfileLink({ insider }: { insider: Pick<V2InsiderDetail, "name" | "owner_cik"> }) {
    return (
        <Link
            className="hover:bg-muted/50 flex w-fit items-center gap-2 rounded-md border px-3 py-1.5 text-sm font-medium"
            data-testid="insider-profile-banner"
            params={{ owner: String(Number(insider.owner_cik)) }}
            to="/insiders/$owner"
        >
            <span>Insider profile</span>
            <span className="text-muted-foreground font-normal">{`${insider.name}: portfolio, changes and the timing of their trades`}</span>
            <ArrowRightIcon aria-hidden className="size-4" />
        </Link>
    );
}

/**
 * The filer page's banner "Insider profile →" (owner 2026-12-11): shown when `GET /v1/insiders/{cik}` answers for this
 * CIK; any other answer (a 404: no Form 3 / 4 / 5 reporting owner) shows nothing. `enabled` = the page asks only for a
 * filer that can be a person (not a 13F manager).
 */
export function InsiderProfileBanner({ cik, enabled }: { cik: string; enabled: boolean }) {
    const owner = insiderIdParam(cik);

    const insider = useInsider(owner ?? "", enabled && owner !== null);

    return insider.data ? <InsiderProfileLink insider={insider.data} /> : null;
}
