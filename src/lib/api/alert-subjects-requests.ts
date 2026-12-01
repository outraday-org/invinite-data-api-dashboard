import type { AlertSubjectIdentifier, AlertSubjectResolution } from "../alerts/subject-selection";
import type { components, paths } from "./alert-subjects-schema";
import type { createTypedApiClient } from "./client.server";

import { throwApiError } from "./errors";

export type ResolveAlertSubjectsInput = {
    inputs: Array<AlertSubjectIdentifier>;
    context: {
        type: components["schemas"]["AlertSubjectContext"]["type"];
        event?: string;
        volumeMode?: string;
        assetClass?: components["schemas"]["AlertSubjectContext"]["asset_class"];
    };
};
export type ResolveAlertSubjectsResponse = {
    data: Array<AlertSubjectResolution>;
};

/** The approved additive resolver uses the same key and inspector transport as the pinned API. */
export async function resolveAlertSubjectsRequest(
    client: ReturnType<typeof createTypedApiClient<paths>>,
    body: ResolveAlertSubjectsInput,
): Promise<ResolveAlertSubjectsResponse> {
    const { data, error, response } = await client.POST("/v1/alert-subjects:resolve", { body: {
        context: {
            type: body.context.type,
            ...(body.context.event ? { event: body.context.event } : {}),
            ...(body.context.volumeMode ? { volume_mode: body.context.volumeMode } : {}),
            ...(body.context.assetClass ? { asset_class: body.context.assetClass } : {}),
        },
        inputs: body.inputs.map(input => ({ kind: input.kind, value: input.value })),
    } });

    if (error) throwApiError(error, response);

    return { data: data.data.map(resolution => ({
        input: resolution.input,
        status: resolution.status,
        subjects: resolution.subjects.map(subject => ({
            cik: subject.cik,
            coverage: subject.coverage,
            exchange: subject.exchange,
            isActive: subject.is_active,
            key: subject.key,
            kind: subject.kind,
            logoUrl: subject.logo_url,
            name: subject.name,
            ownRegistrant: subject.own_registrant,
            symbol: subject.symbol,
        })),
    })) };
}
