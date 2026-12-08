import type { FigmaDiffServerDependencies } from "./core/server";
import { CachedFigmaAPI } from "./infra/cached-figma-api";
import { FetchFigmaAPI } from "./infra/fetch-figma-api";
import { SqliteCacheStorage } from "./infra/sqlite-cache-storage";

export function createFigmaDiffDependenciesFromEnv(): FigmaDiffServerDependencies {
  const accessToken = process.env.FIGMA_ACCESS_TOKEN;
  const fileKey = process.env.FIGMA_FILE_KEY;
  const fileName = process.env.FIGMA_FILE_NAME;

  if (!accessToken || !fileKey) {
    throw new Error("FIGMA_ACCESS_TOKEN and FIGMA_FILE_KEY must be set");
  }

  return {
    fileKey,
    fileName,
    figmaAPI: new CachedFigmaAPI(
      new SqliteCacheStorage(),
      new FetchFigmaAPI({ accessToken, fileKey }),
    ),
  };
}
