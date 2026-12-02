import { afterEach, describe, expect, test } from "bun:test";
import { diffComments } from "../src/core/comments-diff";
import type { GetCommentsResponse } from "../src/core/figma-api";
import { sampleCurrentFile, sampleVersions } from "../src/core/sample-figma-data";
import { createFigmaDiffServer } from "../src/core/server";
import { InMemoryFigmaAPI } from "../src/infra/in-memory-figma-api";

const pageWithNode = (sampleCurrentFile.document.children as unknown as { id: string; name: string; children?: { id: string; name: string }[] }[])
  .find((page) => (page.children?.length ?? 0) > 0)!;
const pageId = pageWithNode.id;
const pageName = pageWithNode.name;
const nodeId = pageWithNode.children![0]!.id;
const nodeName = pageWithNode.children![0]!.name;

function comment(fields: Record<string, unknown>): GetCommentsResponse["comments"][number] {
  return {
    id: "c",
    file_key: "file",
    parent_id: "",
    user: { id: "u", handle: "Tester", img_url: "" },
    created_at: "2026-01-01T00:00:00Z",
    resolved_at: null,
    message: "msg",
    order_id: null,
    reactions: [],
    client_meta: null,
    ...fields,
  } as unknown as GetCommentsResponse["comments"][number];
}

const comments: GetCommentsResponse = {
  comments: [
    comment({ id: "old", created_at: "2026-01-01T00:00:00Z", order_id: "1", client_meta: { node_id: nodeId, node_offset: { x: 0, y: 0 } } }),
    comment({ id: "old-resolved", created_at: "2026-01-01T00:00:00Z", resolved_at: "2026-02-10T00:00:00Z", order_id: "2", message: "fix button", client_meta: { node_id: "999:999", node_offset: { x: 0, y: 0 } } }),
    comment({ id: "new", created_at: "2026-02-05T00:00:00Z", order_id: "3", message: "new comment", client_meta: { node_id: nodeId, node_offset: { x: 0, y: 0 } } }),
    comment({ id: "reply", parent_id: "old", created_at: "2026-02-06T00:00:00Z", message: "a reply" }),
    comment({ id: "later", created_at: "2026-03-05T00:00:00Z", order_id: "4" }),
  ],
};

describe("diffComments", () => {
  test("reports comments added, replies added and threads resolved inside the window by date", () => {
    const diff = diffComments(comments, { from: "2026-02-01T00:00:00Z", to: "2026-03-01T00:00:00Z" }, sampleCurrentFile);

    expect(diff.counts).toEqual({ commentsAdded: 1, repliesAdded: 1, threadsResolved: 1, threadsTouched: 3 });
    expect(diff.events.map((item) => `${item.event}:${item.id}`)).toEqual([
      "added:new",
      "added:reply",
      "resolved:old-resolved",
    ]);
  });

  test("resolves node and page name, and replies inherit thread location", () => {
    const diff = diffComments(comments, { from: "2026-02-01T00:00:00Z", to: "2026-03-01T00:00:00Z" }, sampleCurrentFile);
    const reply = diff.events.find((item) => item.id === "reply")!;

    expect(diff.events[0]).toMatchObject({ nodeId, nodeName, pageId, pageName, orderId: "3" });
    expect(reply).toMatchObject({ kind: "reply", threadId: "old", orderId: "1", nodeId, nodeName, threadMessage: "msg" });
    expect(diff.unknownNodeCount).toBe(1);
  });

  test("window start is exclusive and end is inclusive", () => {
    const diff = diffComments(comments, { from: "2026-02-05T00:00:00Z", to: "2026-03-05T00:00:00Z" });

    expect(diff.events.map((item) => item.id)).toEqual(["reply", "old-resolved", "later"]);
  });
});

const servers: ReturnType<typeof createFigmaDiffServer>[] = [];

afterEach(() => {
  for (const server of servers.splice(0)) {
    server.stop(true);
  }
});

function startServer(): ReturnType<typeof createFigmaDiffServer> {
  const server = createFigmaDiffServer(
    { figmaAPI: new InMemoryFigmaAPI({ comments }), fileKey: "file-key", fileName: "File" },
    { port: 0 },
  );
  servers.push(server);
  return server;
}

describe("comments routes", () => {
  test("comments.json with since/until returns events with figma links", async () => {
    const server = startServer();
    const response = await fetch(new URL("/comments.json?since=2026-02-01T00:00:00Z&until=2026-03-01T00:00:00Z", server.url));
    const payload = await response.json() as { kind: string; counts: { commentsAdded: number }; warnings: string[]; events: { figmaUrl: string | null; summary: string }[] };

    expect(response.status).toBe(200);
    expect(payload.kind).toBe("figma-comments-diff");
    expect(payload.counts.commentsAdded).toBe(1);
    expect(payload.warnings.length).toBe(1);
    expect(payload.events[0]?.figmaUrl).toContain(`node-id=${nodeId.replaceAll(":", "-")}`);
    expect(payload.events[0]?.figmaUrl).not.toContain("version-id");
    expect(payload.events[0]?.summary).toContain("Tester commented #3");
  });

  test("comments.json with version uses version created_at as start", async () => {
    const server = startServer();
    const version = sampleVersions.versions[0]!;
    const response = await fetch(new URL(`/comments.json?version=${version.id}`, server.url));
    const payload = await response.json() as { window: { from: string } };

    expect(response.status).toBe(200);
    expect(payload.window.from).toBe(version.created_at);
  });

  test("comments.json errors for missing window, bad date, unknown version", async () => {
    const server = startServer();

    expect((await fetch(new URL("/comments.json", server.url))).status).toBe(400);
    expect((await fetch(new URL("/comments.json?since=nope", server.url))).status).toBe(400);
    expect((await fetch(new URL("/comments.json?version=missing", server.url))).status).toBe(404);
  });

  test("comments HTML shows dates in WIB", async () => {
    const server = startServer();
    const response = await fetch(new URL("/comments?since=2026-02-01T00:00:00Z&until=2026-03-01T00:00:00Z", server.url));
    const html = await response.text();

    expect(response.status).toBe(200);
    expect(html).toContain("Figma Comments");
    expect(html).toContain("5 Feb 2026 at 07:00");
    expect(html).toContain("(WIB)");
  });
});
