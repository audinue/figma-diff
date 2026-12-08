import { createFigmaDiffServer } from "./core/server";
import { createFigmaDiffDependenciesFromEnv } from "./figma-api-from-env";

const port = Number(process.env.PORT ?? "3000");
const server = createFigmaDiffServer(createFigmaDiffDependenciesFromEnv(), { port });

console.log(`Figma diff server running at ${server.url}`);
