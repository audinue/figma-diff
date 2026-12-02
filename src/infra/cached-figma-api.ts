import type { CacheStorage } from "./cache-storage";
import type {
  FigmaAPI,
  GetCommentsResponse,
  GetFileOptions,
  GetFileResponse,
  GetFileVersionsResponse,
} from "../core/figma-api";

const versionsCacheKey = "figma:file:versions";
const commentsCacheKey = "figma:file:comments";

export class CachedFigmaAPI implements FigmaAPI {
  constructor(
    private readonly cacheStorage: CacheStorage,
    private readonly figmaAPI: FigmaAPI,
  ) {}

  async getFile(options: GetFileOptions): Promise<GetFileResponse> {
    if (options.version !== undefined) {
      return this.getOrSet(
        fileCacheKey(options),
        () => this.figmaAPI.getFile(options),
      );
    }

    const versions = await this.getFileVersions();
    const latestVersionId = versions.versions[0]?.id ?? "none";
    const key = `${fileCacheKey(options)}:${latestVersionId}`;

    return this.getOrSet(key, async () => {
      console.log(
        `${new Date().toISOString()} cache current file miss depth=${options.depth} latestVersionId=${latestVersionId}, fetching from Figma`,
      );
      const file = await this.figmaAPI.getFile(options);
      console.log(
        `${new Date().toISOString()} fetched current file version=${file.version} lastModified=${file.lastModified}`,
      );
      return file;
    });
  }

  async getFileVersions(): Promise<GetFileVersionsResponse> {
    return this.getOrSet(versionsCacheKey, () => this.figmaAPI.getFileVersions());
  }

  async getComments(): Promise<GetCommentsResponse> {
    return this.getOrSet(commentsCacheKey, () => this.figmaAPI.getComments());
  }

  async clearFileVersionsCache(): Promise<void> {
    await this.cacheStorage.delete(versionsCacheKey);
    await this.cacheStorage.delete(commentsCacheKey);
  }

  private async getOrSet<T>(key: string, fetchValue: () => Promise<T>): Promise<T> {
    const cached = await this.cacheStorage.get(key);
    if (cached !== undefined) {
      return JSON.parse(cached) as T;
    }

    const value = await fetchValue();
    await this.cacheStorage.set(key, JSON.stringify(value));
    return value;
  }
}

function fileCacheKey(options: GetFileOptions): string {
  const fileCacheNamespace = `figma:file:depth${options.depth}`;
  return options.version === undefined
    ? `${fileCacheNamespace}:current`
    : `${fileCacheNamespace}:${options.version}`;
}
