import { OPERATIONS } from "./operations.gen";

/** The installed official contract controls activation; unpublished candidate types never enable requests. */
export function cagrCalculationsSupported(): boolean {
    return Object.hasOwn(OPERATIONS.listCagr.sdk.params, "expand");
}
