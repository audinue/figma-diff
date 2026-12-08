import { createFigmaDiffHandler } from "./src/core/server";
import { createFigmaDiffDependenciesFromEnv } from "./src/figma-api-from-env";

process.chdir(import.meta.dir);
console.log = console.error;

const envFile = Bun.file(".env");
if (await envFile.exists()) {
  for (const line of (await envFile.text()).split("\n")) {
    const match = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (match && process.env[match[1]!] === undefined) {
      process.env[match[1]!] = match[2]!.replace(/^["']|["']$/g, "");
    }
  }
}

type Check = {
  checkedAt: string;
  fileName?: string;
  latestVersionId: string;
  latestVersionCreatedAt: string;
  latestVersionUser: string;
  comparedBefore: string | null;
  comparedAfter: string;
  counts: Record<string, number>;
  commentCounts?: Record<string, number>;
  warnings: string[];
  note: string;
};

const logPath = "last-check.json";
const logFile = Bun.file(logPath);
const log: { checks: Check[] } = (await logFile.exists()) ? await logFile.json() : { checks: [] };
const lastCheck = log.checks.at(-1) ?? null;

const handler = createFigmaDiffHandler(createFigmaDiffDependenciesFromEnv());

const getJson = async (path: string): Promise<any> => {
  const response = await handler(new Request(`http://cli${path}`));
  const body = await response.text();
  if (!response.ok) throw new Error(`${path} -> HTTP ${response.status}: ${body.slice(0, 500)}`);
  return JSON.parse(body);
};

if (!process.argv.includes("--no-refresh")) {
  await handler(new Request("http://cli/clear-versions", { method: "POST" }));
}

const versions = await getJson("/versions.json");
const latest = versions.versions[0];
if (!latest) throw new Error("No versions found");

const hasNewVersion = lastCheck !== null && lastCheck.latestVersionId !== latest.id;
const before: string | null = hasNewVersion
  ? lastCheck!.latestVersionId
  : versions.versions[1]?.id ?? null;

const diff = before
  ? await getJson(`/diff.json?before=${encodeURIComponent(before)}&after=${encodeURIComponent(latest.id)}`)
  : null;

const commentsSince = lastCheck?.checkedAt ?? latest.createdAt;
const comments = await getJson(`/comments.json?since=${encodeURIComponent(commentsSince)}`);

const checkedAt = new Date().toISOString().replace(/\.\d{3}Z$/, "Z");
const counts = diff?.summary?.counts ?? {};
const warnings = [...(diff?.warnings ?? []), ...(comments.warnings ?? [])];

const note = [
  lastCheck === null
    ? "First check."
    : hasNewVersion
      ? `New version(s) since last check; compared ${before} -> ${latest.id}.`
      : `No new version since last check; compared two latest versions.`,
  `pagesChanged=${counts.pagesChanged ?? 0} framesAdded=${counts.framesAdded ?? 0} framesRemoved=${counts.framesRemoved ?? 0} framesChanged=${counts.framesChanged ?? 0}.`,
  `${comments.events?.length ?? 0} comment event(s) since ${commentsSince}.`,
].join(" ");

const entry: Check = {
  checkedAt,
  fileName: diff?.summary?.after?.name ?? lastCheck?.fileName ?? process.env.FIGMA_FILE_NAME,
  latestVersionId: latest.id,
  latestVersionCreatedAt: latest.createdAt,
  latestVersionUser: latest.user,
  comparedBefore: before,
  comparedAfter: latest.id,
  counts,
  commentCounts: comments.counts,
  warnings,
  note,
};

log.checks.push(entry);
await Bun.write(logPath, `${JSON.stringify(log, null, 2)}\n`);

const newVersions = lastCheck
  ? versions.versions.filter((version: any) => version.createdAt > lastCheck.latestVersionCreatedAt)
  : [];

process.stdout.write(
  `${JSON.stringify(
    {
      kind: "figma-check",
      lastCheck,
      hasNewVersion,
      newVersions: newVersions.map(({ id, createdAt, user, label, description }: any) => ({ id, createdAt, user, label, description })),
      latest: { id: latest.id, createdAt: latest.createdAt, user: latest.user },
      compared: { before, after: latest.id },
      diff,
      comments,
      logged: entry,
    },
    null,
    2,
  )}\n`,
);
