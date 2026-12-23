// Run after `pnpm run build`: the headers of the approval page as the production SSR entry sends them. No key, no request.
import assert from "node:assert/strict";

import entry from "../dist/server/server.js";

const EXPECTED = {
    "content-security-policy": "frame-ancestors 'none'",
    "referrer-policy": "no-referrer",
    "x-frame-options": "DENY",
    "x-robots-tag": "noindex",
};

const get = path => entry.fetch(new Request(new URL(path, "http://127.0.0.1"), { headers: { accept: "text/html" } }));

for (const path of ["/approve/chg_4fT0qk9ZrX2mVb7LsW1cHnE8yJ5uAd3P", "/approve/unknown", "/APPROVE/chg_1"]) {
    const response = await get(path);

    assert.equal(response.status, 200, path);

    for (const [name, value] of Object.entries(EXPECTED)) assert.equal(response.headers.get(name), value, `${path} ${name}`);

    await response.text();
}

const other = await get("/account");

assert.equal(other.headers.get("x-frame-options"), null, "only the approval page carries them");
await other.body?.cancel();

console.log("approval page: headers ok");
