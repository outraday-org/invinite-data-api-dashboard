import type { ReactNode } from "react";

import type { V2Ipo } from "@/lib/api/types";

import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";

import { IpoFinancialsPanel } from "./ipo-financials-panel";

/** Availability belongs to the offering, never to a sibling registration or the issuer's lifecycle. */
export function IpoStatementsAction({ ipo, onOpen }: { ipo: V2Ipo; onOpen?: (ipo: V2Ipo) => void }) {
    const available = ipo.has_financials === true;

    const inspectable = available || (ipo.has_financials !== false && ipo.sources.registration?.form_family === "S-1");

    if (!inspectable || ipo.ipo_id.startsWith("l-")) return <span className="text-muted-foreground">—</span>;

    if (!onOpen) return available ? <Badge variant="outline">Financials</Badge> : <span className="text-muted-foreground">—</span>;

    return (
        <Badge
            aria-label={`View registration statements for ${ipo.issuer_name || ipo.ipo_id}`}
            className="cursor-pointer whitespace-nowrap hover:bg-muted"
            onClick={(event) => {
                event.stopPropagation();

                onOpen(ipo);
            }}
            render={<button type="button" />}
            variant={available ? "outline" : "ghost"}
        >
            {available ? "Financials" : "View statements"}
        </Badge>
    );
}

/** Both entry points mount the existing billed financials panel only after an explicit offering selection. */
export function IpoStatementsDialog({ children, ipo, onClose }: { children?: ReactNode; ipo: null | V2Ipo; onClose: () => void }) {
    return (
        <Dialog onOpenChange={open => !open && onClose()} open={ipo !== null}>
            <DialogContent className="max-h-[85dvh] overflow-y-auto sm:max-w-4xl">
                <DialogHeader>
                    <DialogTitle>{ipo?.issuer_name ?? "Offering"}</DialogTitle>
                </DialogHeader>
                {ipo && <p className="text-sm text-muted-foreground">{ipo.sources.registration?.track_key ?? ipo.ipo_id}</p>}
                {ipo && (children ?? <IpoFinancialsPanel ipo={ipo} />)}
            </DialogContent>
        </Dialog>
    );
}
