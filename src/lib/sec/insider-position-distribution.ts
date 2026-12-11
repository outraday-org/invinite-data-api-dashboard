import type { InsiderResolvedPosition } from "@/lib/api/types";

type Parts = [stock: bigint, potential: bigint, target: bigint];

type Owner = { cik?: string; id: string; name: string; parts: Parts };

const sum = (parts: Parts) => parts[0] + parts[1] + parts[2];

const add = (a: Parts, b: Parts): Parts => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];

export function loadedPositionClasses(rows: ReadonlyArray<InsiderResolvedPosition>) {
    const classes = new Map<string, { count: number; title: string }>();

    for (const { stock_equivalent: equivalent } of rows) {
        const security = equivalent.security_class;

        if (equivalent.status !== "eligible" || !security || !positiveDecimal(equivalent.quantity)) continue;

        classes.set(security.id, { count: (classes.get(security.id)?.count ?? 0) + 1, title: security.title });
    }

    return [...classes].sort(([a, first], [b, second]) => second.count - first.count || a.localeCompare(b));
}

function positiveDecimal(value: null | string): value is string {
    return value !== null && /^\d+(?:\.\d+)?$/.test(value) && /[1-9]/.test(value);
}

/** Sum the exact share equivalents shown in the loaded rows, grouped by reporting owner. */
export function loadedPositionDistribution(rows: ReadonlyArray<InsiderResolvedPosition>, securityClass: string | undefined) {
    const eligible = rows.flatMap((row) => {
        const equivalent = row.stock_equivalent;

        return securityClass && equivalent.status === "eligible" && equivalent.security_class?.id === securityClass
            && positiveDecimal(equivalent.quantity)
            ? [{ quantity: equivalent.quantity, row }]
            : [];
    });

    const scale = eligible.reduce((maximum, item) => Math.max(maximum, item.quantity.split(".")[1]?.length ?? 0), 0);

    const owners = new Map<string, Owner>();

    for (const { quantity, row } of eligible) {
        const [whole, fraction = ""] = quantity.split(".");

        const units = BigInt(whole + fraction.padEnd(scale, "0"));

        const id = row.owner.cik.replace(/^0+(?=\d)/, "");

        const previous = owners.get(id);

        const parts: Parts = row.stock_equivalent.quantity_basis === "target"
            ? [0n, 0n, units]
            : row.is_derivative ? [0n, units, 0n] : [units, 0n, 0n];

        owners.set(id, { cik: row.owner.cik, id, name: row.owner.name ?? previous?.name ?? `CIK ${row.owner.cik}`, parts: previous ? add(previous.parts, parts) : parts });
    }

    const ranked = [...owners.values()].sort((a, b) => {
        const left = sum(a.parts);

        const right = sum(b.parts);

        return left === right ? a.id.localeCompare(b.id) : left > right ? -1 : 1;
    });

    const combined = ranked.reduce((total, owner) => total + sum(owner.parts), 0n);

    if (ranked.length > 6) {
        const others = ranked.splice(5);

        ranked.push({ id: "other-loaded", name: "Other loaded positions", parts: others.reduce<Parts>((total, owner) => add(total, owner.parts), [0n, 0n, 0n]) });
    }

    const decimal = (units: bigint) => {
        if (!scale || units === 0n) return units.toString();

        const digits = units.toString().padStart(scale + 1, "0");

        return `${digits.slice(0, -scale)}.${digits.slice(-scale)}`;
    };

    return {
        slices: ranked.map(({ cik, id, name, parts }) => {
            const total = decimal(sum(parts));

            return { id, link: cik ? { cik } : undefined, name, parts: { potential: decimal(parts[1]), stock: decimal(parts[0]), target: decimal(parts[2]), total }, value: Number(total) };
        }),
        total: decimal(combined),
    };
}
