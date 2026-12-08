import { createFigmaDiffHandler } from "./core/server";
import { createFigmaDiffDependenciesFromEnv } from "./figma-api-from-env";

const usage = `Usage: bun src/cli.ts <command> [options]

Commands:
  versions                                   List versions
  diff --version <id>                        Selected version vs current
  diff --before <id> --after <id>            Compare two versions
  changes-since --version <id>               Chained changes from version to current
  comments --version <id>                    Comments since version
  comments --before <id> --after <id>        Comments between two versions
  comments --since <ISO> [--until <ISO>]     Comments in date window
  refresh                                    Clear versions + comments cache

Output is JSON on stdout.`;

const writeOutput = (text: string) => process.stdout.write(`${text}\n`);
console.log = console.error;

const routeByCommand: Record<string, string> = {
  versions: "/versions.json",
  diff: "/diff.json",
  "changes-since": "/changes-since.json",
  comments: "/comments.json",
};

const [command, ...rest] = process.argv.slice(2);

if (!command || command === "help" || command === "--help" || command === "-h") {
  writeOutput(usage);
  process.exit(command ? 0 : 1);
}

const query = new URLSearchParams();
for (let index = 0; index < rest.length; index++) {
  const flag = rest[index] ?? "";
  const value = rest[index + 1];
  if (!flag.startsWith("--") || value === undefined || value.startsWith("--")) {
    console.error(`Invalid argument: ${flag}\n\n${usage}`);
    process.exit(1);
  }
  query.set(flag.slice(2), value);
  index++;
}

const handler = createFigmaDiffHandler(createFigmaDiffDependenciesFromEnv());

if (command === "refresh") {
  await handler(new Request("http://cli/clear-versions", { method: "POST" }));
  writeOutput(JSON.stringify({ kind: "figma-refresh", ok: true }));
  process.exit(0);
}

const route = routeByCommand[command];
if (!route) {
  console.error(`Unknown command: ${command}\n\n${usage}`);
  process.exit(1);
}

const response = await handler(new Request(`http://cli${route}?${query}`));
const body = await response.text();

if (!response.ok) {
  console.error(`HTTP ${response.status}`);
  console.error(response.headers.get("content-type")?.includes("json") ? body : body.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim());
  process.exit(1);
}

writeOutput(JSON.stringify(JSON.parse(body), null, 2));
