import type { GetCommentsResponse, GetFileResponse } from "./figma-api";

type Comment = GetCommentsResponse["comments"][number];

export type CommentsDiffWindow = {
  from: string;
  to: string;
};

export type CommentsDiffEvent = {
  event: "added" | "resolved";
  at: string;
  kind: "comment" | "reply";
  id: string;
  threadId: string;
  orderId: string | null;
  user: string;
  message: string;
  threadMessage: string | null;
  createdAt: string;
  resolvedAt: string | null;
  nodeId: string | null;
  nodeName: string | null;
  pageId: string | null;
  pageName: string | null;
};

export type CommentsDiffResult = {
  window: CommentsDiffWindow;
  counts: {
    commentsAdded: number;
    repliesAdded: number;
    threadsResolved: number;
    threadsTouched: number;
  };
  totalComments: number;
  unknownNodeCount: number;
  events: CommentsDiffEvent[];
};

type NodeLocation = {
  name: string;
  pageId: string;
  pageName: string;
};

export function diffComments(
  commentsResponse: GetCommentsResponse,
  window: CommentsDiffWindow,
  currentFile?: GetFileResponse,
): CommentsDiffResult {
  const comments = commentsResponse.comments;
  const byId = new Map(comments.map((comment) => [comment.id, comment]));
  const nodeLocations = currentFile === undefined ? new Map() : indexNodeLocations(currentFile);
  const from = Date.parse(window.from);
  const to = Date.parse(window.to);
  const inWindow = (value: string | null | undefined): value is string => {
    if (value === null || value === undefined || value === "") {
      return false;
    }
    const time = Date.parse(value);
    return time > from && time <= to;
  };
  const events: CommentsDiffEvent[] = [];

  for (const comment of comments) {
    if (inWindow(comment.created_at)) {
      events.push(buildEvent("added", comment.created_at, comment, byId, nodeLocations));
    }

    if (!isReply(comment) && inWindow(comment.resolved_at)) {
      events.push(buildEvent("resolved", comment.resolved_at, comment, byId, nodeLocations));
    }
  }

  events.sort((left, right) => Date.parse(left.at) - Date.parse(right.at));

  return {
    window,
    counts: {
      commentsAdded: events.filter((item) => item.event === "added" && item.kind === "comment").length,
      repliesAdded: events.filter((item) => item.event === "added" && item.kind === "reply").length,
      threadsResolved: events.filter((item) => item.event === "resolved").length,
      threadsTouched: new Set(events.map((item) => item.threadId)).size,
    },
    totalComments: comments.length,
    unknownNodeCount: events.filter((item) => item.nodeId !== null && item.nodeName === null).length,
    events,
  };
}

function buildEvent(
  event: "added" | "resolved",
  at: string,
  comment: Comment,
  byId: Map<string, Comment>,
  nodeLocations: Map<string, NodeLocation>,
): CommentsDiffEvent {
  const reply = isReply(comment);
  const thread = reply ? byId.get(comment.parent_id ?? "") : comment;
  const nodeId = commentNodeId(thread ?? comment);
  const location = locateNode(thread ?? comment, nodeId, nodeLocations);

  return {
    event,
    at,
    kind: reply ? "reply" : "comment",
    id: comment.id,
    threadId: reply ? comment.parent_id ?? comment.id : comment.id,
    orderId: thread?.order_id ?? null,
    user: comment.user.handle,
    message: comment.message,
    threadMessage: reply ? thread?.message ?? null : null,
    createdAt: comment.created_at,
    resolvedAt: (thread ?? comment).resolved_at ?? null,
    nodeId,
    nodeName: location?.name ?? null,
    pageId: location?.pageId ?? null,
    pageName: location?.pageName ?? null,
  };
}

function isReply(comment: Comment): boolean {
  return typeof comment.parent_id === "string" && comment.parent_id !== "";
}

function commentNodeId(comment: Comment): string | null {
  const meta = comment.client_meta as Record<string, unknown> | null | undefined;
  return typeof meta?.node_id === "string" ? meta.node_id : null;
}

function locateNode(
  comment: Comment,
  nodeId: string | null,
  nodeLocations: Map<string, NodeLocation>,
): NodeLocation | undefined {
  const meta = comment.client_meta as Record<string, unknown> | null | undefined;
  const stablePath = Array.isArray(meta?.stable_path)
    ? meta.stable_path.filter((item): item is string => typeof item === "string")
    : [];
  const candidates = [nodeId, ...[...stablePath].reverse()].filter(
    (item): item is string => item !== null,
  );

  for (const candidate of candidates) {
    const location = nodeLocations.get(candidate);
    if (location !== undefined) {
      return location;
    }
  }

  return undefined;
}

function indexNodeLocations(file: GetFileResponse): Map<string, NodeLocation> {
  const locations = new Map<string, NodeLocation>();

  for (const page of file.document.children) {
    const visit = (node: Record<string, unknown>): void => {
      if (typeof node.id === "string") {
        locations.set(node.id, {
          name: typeof node.name === "string" ? node.name : "",
          pageId: page.id,
          pageName: page.name,
        });
      }
      if (Array.isArray(node.children)) {
        for (const child of node.children) {
          visit(child as Record<string, unknown>);
        }
      }
    };
    visit(page as unknown as Record<string, unknown>);
  }

  return locations;
}
