import type { CommentsDiffEvent, CommentsDiffResult } from "./comments-diff";
import { html, raw } from "./html";

export type CommentsViewOptions = {
  fileKey: string;
  fileName?: string;
};

export function renderCommentsView(
  diff: CommentsDiffResult,
  options: CommentsViewOptions,
): string {
  return html`
    <main class="diff-result">
      <header class="diff-result__header">
        <h1>Figma Comments</h1>
        <p>${formatDate(diff.window.from)} -> ${formatDate(diff.window.to)} (WIB)</p>
      </header>
      <section class="diff-result__summary" aria-label="Summary">
        ${raw(renderSummaryItem("Comments added", diff.counts.commentsAdded))}
        ${raw(renderSummaryItem("Replies added", diff.counts.repliesAdded))}
        ${raw(renderSummaryItem("Threads resolved", diff.counts.threadsResolved))}
        ${raw(renderSummaryItem("Threads touched", diff.counts.threadsTouched))}
      </section>
      <section class="diff-result__pages" aria-label="Comment events">
        ${diff.events.length === 0
          ? raw(html`<p>No comment activity in this window.</p>`)
          : diff.events.map((event) => raw(renderEvent(event, options)))}
      </section>
    </main>
  `;
}

function renderSummaryItem(label: string, value: number): string {
  return html`
    <div class="diff-result__summary-item">
      <span>${label}</span>
      <strong>${value}</strong>
    </div>
  `;
}

function renderEvent(event: CommentsDiffEvent, options: CommentsViewOptions): string {
  const status = event.event === "resolved" ? "removed" : "added";
  const label = event.orderId === null ? "" : `#${event.orderId} `;
  const heading = event.event === "resolved"
    ? `Resolved ${label}`
    : event.kind === "reply"
      ? `Reply in ${label}by ${event.user}`
      : `Comment ${label}by ${event.user}`;
  const where = event.nodeName === null
    ? event.nodeId ?? "File"
    : `${event.pageName} / ${event.nodeName}`;

  return html`
    <section class="diff-frame diff-frame--${status}">
      <h3>${heading}</h3>
      <p><time datetime="${event.at}">${formatDate(event.at)}</time> · ${where}</p>
      <p>Created ${formatDate(event.createdAt)}${event.resolvedAt === null ? "" : ` · Resolved ${formatDate(event.resolvedAt)}`}</p>
      ${event.threadMessage === null
        ? ""
        : raw(html`<p><em>Thread: ${event.threadMessage}</em></p>`)}
      <p>${event.message}</p>
      ${event.nodeId === null
        ? ""
        : raw(html`<a href="${figmaNodeUrl(options, event.nodeId)}" target="_blank" rel="noreferrer">Open in Figma</a>`)}
    </section>
  `;
}

function figmaNodeUrl(options: CommentsViewOptions, nodeId: string): string {
  const filePath = options.fileName === undefined || options.fileName === ""
    ? encodeURIComponent(options.fileKey)
    : `${encodeURIComponent(options.fileKey)}/${encodeURIComponent(options.fileName)}`;
  const params = new URLSearchParams({ "node-id": nodeId.replaceAll(":", "-") });

  return `https://www.figma.com/design/${filePath}?${params.toString()}`;
}

function formatDate(value: string): string {
  return new Intl.DateTimeFormat("en-GB", {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Asia/Jakarta",
  }).format(new Date(value));
}
