import type { createTypedApiClient } from "./client.server";
import type { components, paths } from "./alert-subjects-schema";
import { throwApiError } from "./errors";
import type { AlertSubjectIdentifier, AlertSubjectResolution } from "../alerts/subject-selection";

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
        inputs: body.inputs.map((input) => ({ kind: input.kind, value: input.value })),
        context: {
            type: body.context.type,
            ...(body.context.event ? { event: body.context.event } : {}),
            ...(body.context.volumeMode ? { volume_mode: body.context.volumeMode } : {}),
            ...(body.context.assetClass ? { asset_class: body.context.assetClass } : {}),
        },
    } });
    if (error) throwApiError(error, response);
    if (!data) throw new Error("The API returned no subject resolutions. Retry verification.");
    return { data: data.data.map((resolution) => ({
        input: resolution.input,
        status: resolution.status,
        subjects: resolution.subjects.map((subject) => ({
            key: subject.key,
            kind: subject.kind,
            symbol: subject.symbol,
            cik: subject.cik,
            name: subject.name,
            exchange: subject.exchange,
            coverage: subject.coverage,
            logoUrl: subject.logo_url,
            isActive: subject.is_active,
            ownRegistrant: subject.own_registrant,
        })),
    })) };
}
