import { QueryClientContext } from "@tanstack/react-query";
import * as React from "react";

import type { OperationId, OperationTier } from "@/lib/api/operations.gen";

import { Badge } from "@/components/ui/badge";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { OPERATIONS } from "@/lib/api/operations.gen";
import { useMe } from "@/lib/api/queries";
import { operationPlanReaches } from "@/lib/api/request-meta";
import { formatNumber } from "@/lib/format";

/** The plan names a badge shows (the operation's `x-tier`; every member of the generated `PLAN_ORDER`). */
export const TIER_BADGE_LABELS: Record<OperationTier, string> = {
    enterprise: "ENTERPRISE",
    free: "FREE",
    lite: "LITE",
    pro: "PRO",
    standard: "STANDARD",
};

/** Only separate products carry a minimum-plan badge. */
export function tierLabel(operationId: OperationId): null | string {
    const { freeTrial, tier } = OPERATIONS[operationId];

    return tier && !freeTrial ? TIER_BADGE_LABELS[tier] : null;
}

/**
 * The base cost in the pinned spec, not the debit. `unit` names what one request is ("page", "request").
 */
export function creditText(operationId: OperationId, unit: "page" | "request" = "page"): null | string {
    const credits = OPERATIONS[operationId].credits;

    if (credits === null) return null;

    if (credits === 0) return `0 base credits per ${unit}`;

    return `${formatNumber(credits)} base ${credits === 1 ? "credit" : "credits"} per ${unit}. The actual charge may differ.`;
}

/** A billed control with its cost in a tooltip (`render` = the control, e.g. a `Button`). */
export function CreditHint({ children, operationId, render, unit }: {
    children: React.ReactNode;
    operationId: OperationId;
    render: React.ReactElement;
    unit?: "page" | "request";
}) {
    const text = creditText(operationId, unit);

    if (!text) return React.cloneElement(render, undefined, children);

    return (
        <Tooltip>
            <TooltipTrigger render={render}>{children}</TooltipTrigger>
            <TooltipContent>{text}</TooltipContent>
        </Tooltip>
    );
}

/**
 * Whether the key's plan reaches an operation (`useMe()`'s plan vs the generated operation, `operationPlanReaches`); null while
 * the plan is unknown. A page that defaults to a higher-tier view uses it to start below the plan instead of asking
 * for a refusal.
 */
export function usePlanAllows(operationId: OperationId): boolean | null {
    const { data: me } = useMe();

    return me ? operationPlanReaches(me.plan, operationId) : null;
}

function PlanBadgeForPlan({ operationId, tier }: { operationId: OperationId; tier: OperationTier }) {
    const { data: me } = useMe();

    // Unknown plan (no answer yet): no badge rather than a wrong one.
    if (!me) return null;

    const label = TIER_BADGE_LABELS[tier];

    const reaches = operationPlanReaches(me.plan, operationId);

    if (reaches !== false) return null;

    return (
        <Badge className="ml-1" title={`Needs the ${label} plan`} variant="outline">
            {label}
        </Badge>
    );
}

/** Only separate products with a known access restriction need a badge. */
export function PlanBadge({ operationId }: { operationId: OperationId }) {
    const client = React.useContext(QueryClientContext);

    const { freeTrial, tier } = OPERATIONS[operationId];

    if (!client || freeTrial || !tier) return null;

    return <PlanBadgeForPlan operationId={operationId} tier={tier} />;
}
