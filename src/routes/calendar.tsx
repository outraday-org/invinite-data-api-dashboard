import { createFileRoute, redirect } from "@tanstack/react-router";

import { validateCalendarSearch } from "@/routes/$ticker/earnings-calls/-components/calendar-filters";

/** Keep saved calendar links and their filters working after the route rename. */
export const Route = createFileRoute("/calendar")({
    beforeLoad: ({ search }) => {
        throw redirect({ search, statusCode: 301, to: "/earnings-calendar" });
    },
    validateSearch: validateCalendarSearch,
});
