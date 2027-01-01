/**
 * The adopted Guidance contract: Data API major 16 and the `x-guidance-metrics` catalog (version + semantic
 * fingerprint of `openapi.json`, proved equal by `guidance-contract.test.ts`). Only Guidance query keys carry it: a pin
 * change starts fresh Guidance pages, cursors and histories, and never reuses or appends rows of an older identity;
 * every other query cache keeps its state.
 */
export const GUIDANCE_CONTRACT = {
    catalogVersion: 1,
    fingerprint: "483e1d7bf4abd221a128b7176870b66dad4c7e2e1c4ee9b6a8ac2251067e99a4",
    major: 16,
} as const;

export const GUIDANCE_CONTRACT_STAMP = `v${GUIDANCE_CONTRACT.major}:${GUIDANCE_CONTRACT.catalogVersion}:${GUIDANCE_CONTRACT.fingerprint}`;

/** Query keys of Guidance: `["v2", "guidance", <stamp>, …]`. */
export const GUIDANCE_KEY_ROOT = ["v2", "guidance"] as const;
