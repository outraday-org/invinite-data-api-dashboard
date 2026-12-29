import { z } from "zod";

/**
 * The input schemas every server function module shares (`server-functions*.ts`): the stored key, an API resource id,
 * and one cursor page. One copy, so a bound changes in one place.
 */

/** The stored API key: trimmed; empty = none (`createApiClient` then answers a typed 401 without a request). */
export const apiKeySchema = z
    .string()
    .transform(val => val.trim())
    .pipe(z.string().min(1))
    .optional();

/** An id of the API (`alt_…`, `evt_…`, `whk_…`, `scr_…`; `maxLength` 64 in the spec). */
export const resourceIdSchema = z.string().trim().min(1).max(64);

/** The previous page's `next_cursor`. */
export const cursorSchema = z.string().min(1).optional();

/** `limit` of a cursor list (1–200). */
export const pageLimitSchema = z.number().int().min(1).max(200).optional();

/** The two fields of a cursor page, spread into an input object. */
export const pageInput = { cursor: cursorSchema, limit: pageLimitSchema };

/**
 * Normalizes an explicit comma-separated string or string array into a non-empty, deduplicated CSV string.
 * Refuses empty explicit lists (`[]`, `""`, `","`, `" , "`) before any upstream API request is dispatched.
 */
export function explicitNonEmptyListSchema(options?: {
    itemMaxLength?: number;
    itemPattern?: RegExp;
    maxItems?: number;
}) {
    const itemMax = options?.itemMaxLength ?? 120;

    const maxItems = options?.maxItems ?? 50;

    return z.union([z.string(), z.array(z.string())]).transform((raw, ctx) => {
        const parts = (Array.isArray(raw) ? raw : raw.split(","))
            .map(part => part.trim())
            .filter(part => part.length > 0);

        if (parts.length === 0) {
            ctx.addIssue({ code: "custom", message: "Explicit list must contain at least one non-empty value" });

            return z.NEVER;
        }

        const unique = [...new Set(parts)];

        if (unique.length > maxItems) {
            ctx.addIssue({ code: "custom", message: `At most ${maxItems} values are allowed` });

            return z.NEVER;
        }

        for (const item of unique) {
            if (item.length > itemMax) {
                ctx.addIssue({ code: "custom", message: `Value "${item.slice(0, 24)}..." exceeds ${itemMax} characters` });

                return z.NEVER;
            }

            if (options?.itemPattern && !options.itemPattern.test(item)) {
                ctx.addIssue({ code: "custom", message: `Invalid list value "${item}"` });

                return z.NEVER;
            }
        }

        return unique.join(",");
    });
}
