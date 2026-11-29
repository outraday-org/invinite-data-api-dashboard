import { OPERATIONS } from "./operations.gen";

/** Only the installed official contract can enable expansion requests. */
export function cagrCalculationsSupported(): boolean {
    return Object.hasOwn(OPERATIONS.listCagr.sdk.params, "expand");
}
