import { describe, expect, it } from "vitest";

import type { PersonCall } from "./people";

import { personCalls, personDetail, personRoleLabel, personSubjectLabel, roleHistory } from "./people";
import { EVENT_IDS, PERSON_ANALYST, PERSON_EVENTS, PERSON_EXECUTIVE, PERSON_PARTICIPATIONS } from "./people-fixtures";

describe("people labels", () => {
    it("names the role; the investor-relations host by its kind", () => {
        expect(personRoleLabel(PERSON_ANALYST)).toBe("Analyst");

        expect(personRoleLabel({ kind: "ir_host", role: "executive" })).toBe("Investor relations");

        expect(personSubjectLabel(PERSON_EXECUTIVE)).toBe("John Ternus · Executive");

        expect(personSubjectLabel(null)).toBe("Person");
    });

    it("the detail is the latest title, else the firm, else nothing", () => {
        expect(personDetail(PERSON_ANALYST)).toBe("Analyst, Arete Research");

        expect(personDetail({ current_firm: "JP Morgan", current_title: " ", firm: null })).toBe("JP Morgan");

        expect(personDetail({ current_firm: null, current_title: null, firm: null })).toBeNull();
    });
});

describe("personCalls", () => {
    it("newest first by the event's date; a call whose event is unknown keeps the API order after the dated ones", () => {
        const calls = personCalls(PERSON_PARTICIPATIONS.data, PERSON_EVENTS);

        expect(calls.map(call => call.participation.event_id)).toEqual([EVENT_IDS.crto, EVENT_IDS.aapl, EVENT_IDS.nvda, EVENT_IDS.unknown]);

        expect(calls.at(-1)?.event).toBeNull();
    });

    it("no event known yet: the API order", () => {
        expect(personCalls(PERSON_PARTICIPATIONS.data, new Map()).map(call => call.participation.event_id)).toEqual(PERSON_PARTICIPATIONS.data.map(row => row.event_id));
    });
});

describe("roleHistory", () => {
    const history = (observations: Array<{ firm: null | string; title: null | string }>) => {
        const event = PERSON_EVENTS.get(EVENT_IDS.aapl)!;

        const calls: Array<PersonCall> = observations.map((observation, index) => ({
            event: { ...event, scheduled_at: `2026-10-${String(index + 1).padStart(2, "0")}T12:00:00.000Z` },
            participation: { ...PERSON_PARTICIPATIONS.data[0], ...observation },
        }));

        return { calls, stretches: roleHistory(calls) };
    };

    it("joins missing titles within the same firm and learns the known title without changing call evidence", () => {
        const { calls, stretches } = history([
            { firm: "UBS", title: null },
            { firm: "UBS", title: "Analyst, UBS" },
            { firm: "UBS", title: " " },
            { firm: "UBS", title: "Analyst, UBS" },
        ]);

        expect(stretches).toEqual([{ calls: 4, firm: "UBS", from: calls[0].event!.scheduled_at, title: "Analyst, UBS", to: calls[3].event!.scheduled_at }]);

        expect(calls[0].participation.title).toBeNull();
    });

    it("preserves explicit title and firm changes even with missing titles between them", () => {
        const { stretches } = history([
            { firm: "UBS", title: "Analyst" },
            { firm: "UBS", title: null },
            { firm: "UBS", title: "Managing Director" },
            { firm: "Other firm", title: null },
        ]);

        expect(stretches.map(({ calls, firm, title }) => ({ calls, firm, title }))).toEqual([
            { calls: 1, firm: "Other firm", title: null },
            { calls: 1, firm: "UBS", title: "Managing Director" },
            { calls: 2, firm: "UBS", title: "Analyst" },
        ]);
    });

    it("leaves uninformative calls out of stretches and their counts", () => {
        const { stretches } = history([
            { firm: "UBS", title: "Analyst" },
            { firm: null, title: null },
            { firm: " ", title: " " },
            { firm: "UBS", title: "Analyst" },
        ]);

        expect(stretches).toHaveLength(1);

        expect(stretches[0].calls).toBe(2);

        expect(history([{ firm: null, title: null }]).stretches).toEqual([]);
    });

    it("does not assume a firm for a title-only observation", () => {
        expect(history([{ firm: "UBS", title: "Analyst" }, { firm: null, title: "Analyst" }]).stretches).toHaveLength(2);
    });

    it("joins consecutive calls with the same title and firm, newest stretch first, undated calls left out", () => {
        const stretches = roleHistory(personCalls(PERSON_PARTICIPATIONS.data, PERSON_EVENTS));

        expect(stretches).toEqual([
            { calls: 2, firm: "Arete Research", from: "2026-10-30T20:30:00.000Z", title: "Analyst, Arete Research", to: "2026-11-04T13:00:00.000Z" },
            { calls: 1, firm: "Rete", from: "2026-02-26T09:30:00.000Z", title: "Analyst, Rete", to: "2026-02-26T09:30:00.000Z" },
        ]);
    });

    it("compares titles and firms without case or outer spaces", () => {
        const [first, second] = PERSON_PARTICIPATIONS.data;

        const calls = personCalls(
            [first, { ...second, firm: " arete research ", title: "analyst, arete research" }],
            PERSON_EVENTS,
        );

        expect(roleHistory(calls)).toHaveLength(1);
    });
});
