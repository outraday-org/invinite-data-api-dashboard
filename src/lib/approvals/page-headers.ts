/**
 * The response headers of `/approve/*`: no other site may show the Approve button in a frame, the address is never sent
 * on as a referrer, and no search engine lists the page. The route sets them on the rendered page; `netlify.toml`
 * repeats them for what Netlify answers itself (its header rules do not reach a function's response).
 */
export const APPROVAL_PAGE_HEADERS = {
    "Content-Security-Policy": "frame-ancestors 'none'",
    "Referrer-Policy": "no-referrer",
    "X-Frame-Options": "DENY",
    "X-Robots-Tag": "noindex",
};
