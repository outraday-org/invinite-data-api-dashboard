import { createFileRoute } from "@tanstack/react-router";

import { ApprovalPage } from "@/components/approvals/approval-page";
import { APPROVAL_PAGE_HEADERS } from "@/lib/approvals/page-headers";
import { titleHead } from "@/lib/layout";

/** `/approve/<preview id>#<one-time code>`: the link an assistant gives for a change it prepared. In no menu. */
export const Route = createFileRoute("/approve/$previewId")({
    component: ApproveRoute,
    head: () => titleHead("Approve a change"),
    headers: () => APPROVAL_PAGE_HEADERS,
});

function ApproveRoute() {
    const { previewId } = Route.useParams();

    return <ApprovalPage previewId={previewId} />;
}
