import type * as React from "react";

import { Link } from "@tanstack/react-router";

import { cn } from "@/lib/utils";

export type TraderKind = "insider" | "politician";

/** The id of an insider in the URL: the reporting-owner CIK without padding (the API accepts any padding). */
export function insiderIdParam(cik: null | string | undefined) {
    return cik && /^\d{1,10}$/.test(cik) && Number(cik) > 0 ? String(Number(cik)) : null;
}

/**
 * A person who trades, as a link to their own page (owner 2026-12-11): an insider (Form 3 / 4 / 5 reporting owner,
 * `/insiders/$owner`) or a member of Congress (`/politicians/$politician`). Without an id it is plain text (an insider
 * row can lack the owner CIK). 13F managers and other filers keep `SecurityLink` → `/sec/$cik`; a speaker on a call keeps
 * `PersonLink` → `/people/$personId`.
 */
export function TraderLink({ children, className, id, kind }: { children: React.ReactNode; className?: string; id: null | string | undefined; kind: TraderKind }) {
    const linkClass = cn("underline-offset-4 hover:underline", className);

    if (kind === "politician") {
        return id
            ? <Link className={linkClass} params={{ politician: id }} title="Politician profile" to="/politicians/$politician">{children}</Link>
            : <span className={className}>{children}</span>;
    }

    const owner = insiderIdParam(id);

    return owner
        ? <Link className={linkClass} params={{ owner }} title="Insider profile" to="/insiders/$owner">{children}</Link>
        : <span className={className}>{children}</span>;
}
