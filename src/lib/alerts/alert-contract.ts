import { z } from "zod";

import type { AlertType, CreateAlertRequest, UpdateAlertRequest } from "@/lib/api/types";

import { ALERT_TYPE_FIELDS } from "@/lib/api/operations.gen";
import { isRecord } from "@/lib/guards";

const validators = new Map<AlertType, z.ZodType>();

const fieldValidators = new Map<string, z.ZodType>();

/** Compile only the selected variant; no remote schema fetch or prose-derived rules. */
export function createValidator(type: AlertType) {
    let validator = validators.get(type);

    if (!validator) {
        // Generated variants are individually checked against JSONSchema. A generic schema view
        // avoids optional undefined keys inferred across heterogeneous constraint branches.
        const schema: Record<string, unknown> = ALERT_TYPE_FIELDS[type].requestSchema;

        validator = z.fromJSONSchema(schema);

        validators.set(type, validator);
    }

    return validator;
}

/** The runtime boundary between free editor text and SDK 13's correlated request union. */
export function isCreateAlertRequest(value: unknown): value is CreateAlertRequest {
    if (!isRecord(value) || typeof value.type !== "string" || !Object.hasOwn(ALERT_TYPE_FIELDS, value.type)) return false;

    return createValidator(value.type as AlertType).safeParse(value).success;
}

/** The selected field alone, for retaining shared editor values across a type switch. */
export function fieldValidator(type: AlertType, group: "condition" | "trigger", name: string) {
    const key = `${type}.${group}.${name}`;

    let validator = fieldValidators.get(key);

    if (!validator) {
        const properties = ALERT_TYPE_FIELDS[type].requestSchema.properties[group].properties;

        const schema = Object.entries(properties).find(([field]) => field === name)?.[1];

        if (!schema) return null;

        validator = z.fromJSONSchema(schema);

        fieldValidators.set(key, validator);
    }

    return validator;
}

type RequestMember = Exclude<keyof (typeof ALERT_TYPE_FIELDS)[AlertType]["requestSchema"]["properties"], "type">;

export function requestMemberValidator(type: AlertType, member: RequestMember) {
    const key = `${type}.${member}`;

    let validator = fieldValidators.get(key);

    if (!validator) {
        // Generated variants are checked individually; the inferred union adds optional undefined keys.
        const schema: Record<string, unknown> = ALERT_TYPE_FIELDS[type].requestSchema.properties[member];

        validator = z.fromJSONSchema(schema);

        fieldValidators.set(key, validator);
    }

    return validator;
}

/** A typed PATCH uses exactly the create schema's condition/trigger members, individually optional. */
export function isTypedUpdate(
    value: Pick<UpdateAlertRequest, "client_reference_id" | "external_user_id" | "metadata" | "version" | "webhook_ids"> & { type: AlertType; condition?: unknown; trigger?: unknown },
    onIssue: (member: "condition" | "trigger", issue: z.core.$ZodIssue) => void,
): value is Extract<UpdateAlertRequest, { type: AlertType }> {
    let valid = true;

    for (const member of ["condition", "trigger"] as const) {
        if (value[member] === undefined) continue;

        const parsed = requestMemberValidator(value.type, member).safeParse(value[member]);

        if (!parsed.success) {
            valid = false;

            for (const issue of parsed.error.issues) onIssue(member, issue);
        }
    }

    return valid;
}
