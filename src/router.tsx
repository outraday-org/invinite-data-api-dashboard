import { createRouter } from "@tanstack/react-router";

import { NotFound } from "@/components/ui/not-found";
import { RouteError, RoutePending } from "@/components/ui/route-states";
import { watchApprovalLink } from "@/lib/approvals/challenge-store";

// Import the generated route tree
import { routeTree } from "./routeTree.gen";

// Create a new router instance
export const getRouter = () => {
    // First: the router must never see the one-time code of an approval link.
    if (typeof window !== "undefined") watchApprovalLink();

    const router = createRouter({
        defaultErrorComponent: RouteError,
        defaultNotFoundComponent: NotFound,
        defaultPendingComponent: RoutePending,
        defaultPreloadStaleTime: 0,
        routeTree,
        scrollRestoration: true,
    });

    return router;
};
