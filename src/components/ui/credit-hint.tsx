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

/** The badge label of the plan an operation needs (its `x-tier`): "PRO", "LITE", …; null for an operation without one. */
export function tierLabel(operationId: OperationId): null | string {
    const tier = OPERATIONS[operationId].tier;

    return tier ? TIER_BADGE_LABELS[tier] : null;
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

    if (reaches === null) return null;

    if (reaches) {
        // A FREE key reaches it as the trial; beyond the trial it needs the paid plan the operation names.
        return me.plan === "free"
            ? <Badge className="ml-1" title={`Part of the Free trial; needs the ${label} plan beyond it`} variant="outline">Free trial</Badge>
            : null;
    }

    return (
        <Badge className="ml-1" title={`Needs the ${label} plan`} variant="outline">
            {label}
        </Badge>
    );
}

/**
 * The nominal plan badge of a billed control, shown before any request: the paid plan (LITE / STANDARD / PRO / ENTERPRISE) when the key's plan does not reach it,
 * "Free trial" for a FREE key on an operation the trial reaches. Nothing for a FREE-tier operation, when the plan
 * includes it, while the plan is unknown, or outside a query client (pure view tests).
 */
export function PlanBadge({ operationId }: { operationId: OperationId }) {
    const client = React.useContext(QueryClientContext);

    const tier = OPERATIONS[operationId].tier;

    if (!client || !tier || tier === "free") return null;

    return <PlanBadgeForPlan operationId={operationId} tier={tier} />;
}
