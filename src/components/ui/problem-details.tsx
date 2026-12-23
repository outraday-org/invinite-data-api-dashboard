import { ExternalLink } from "lucide-react";

import { CopyButton } from "@/components/ui/copy-button";
import { ApiRequestError, nextStepText, omittedText } from "@/lib/api/errors";

/**
 * What to do about a refused request, under its message: the fix of each parameter, the remedy, whether to wait or to
 * stop, the code with its docs page and the request id support asks for. Only what the API sent is shown; nothing for
 * an error that is no API answer. `requestId={false}` where the page shows the id itself.
 */
export function ProblemDetails({ error, requestId = true }: { error: unknown; requestId?: boolean }) {
    if (!(error instanceof ApiRequestError)) return null;

    const { docsUrl, errors = [], omittedCount, remedy } = error.body;

    // A single problem repeats the message: only its fix is new.
    const fixes = errors
        .map(problem => ({ detail: problem.detail === error.message ? null : problem.detail, param: problem.param, remedy: problem.remedy ?? null }))
        .filter(problem => problem.detail !== null || problem.remedy !== null);

    const ownRemedy = remedy && !fixes.some(fix => fix.remedy === remedy) && !error.message.includes(remedy) ? remedy : null;

    const next = nextStepText(error);

    const id = requestId ? error.requestId : null;

    if (fixes.length === 0 && !omittedCount && !ownRemedy && !next && !docsUrl && !id) return null;

    return (
        <div className="mt-1.5 flex flex-col gap-1.5" data-testid="problem-details">
            {fixes.length > 0 && (
                <ul className="flex flex-col gap-1">
                    {fixes.map((fix, index) => (
                        <li key={index}>
                            {fix.param && <code className="text-foreground mr-1.5 font-mono text-xs">{fix.param}</code>}
                            {[fix.detail, fix.remedy].filter(Boolean).join(" ")}
                        </li>
                    ))}
                </ul>
            )}
            {omittedCount && <p>{omittedText(omittedCount)}</p>}
            {(ownRemedy || next) && <p>{[ownRemedy, next].filter(Boolean).join(" ")}</p>}
            <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
                <code className="font-mono">{error.reason ?? error.code}</code>
                {docsUrl && (
                    <a className="inline-flex items-center gap-1 underline underline-offset-2" href={docsUrl} rel="noopener noreferrer" target="_blank">
                        About this error
                        <ExternalLink aria-hidden className="size-3" />
                    </a>
                )}
                {id && (
                    <span className="inline-flex min-w-0 items-center gap-1">
                        Request id
                        <code className="font-mono break-all">{id}</code>
                        <CopyButton label="Copy the request id" value={id} />
                    </span>
                )}
            </p>
        </div>
    );
}
