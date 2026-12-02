import type {
  FigmaAPI,
  GetCommentsResponse,
  GetFileOptions,
  GetFileResponse,
  GetFileVersionsResponse,
} from "../core/figma-api";

export type FetchFigmaAPIOptions = {
  fileKey: string;
  accessToken: string;
};

export class FetchFigmaAPI implements FigmaAPI {
  private readonly fileKey: string;
  private readonly accessToken: string;

  constructor(options: FetchFigmaAPIOptions) {
    this.fileKey = options.fileKey;
    this.accessToken = options.accessToken;
  }

  async getFile(options: GetFileOptions): Promise<GetFileResponse> {
    const url = new URL(`https://api.figma.com/v1/files/${this.fileKey}`);
    url.searchParams.set("depth", String(options.depth));

    if (options.version !== undefined) {
      url.searchParams.set("version", options.version);
    }

    return fetchFigma<GetFileResponse>(url, this.accessToken);
  }

  async getFileVersions(): Promise<GetFileVersionsResponse> {
    return fetchFigma<GetFileVersionsResponse>(
      new URL(`https://api.figma.com/v1/files/${this.fileKey}/versions`),
      this.accessToken,
    );
  }

  async getComments(): Promise<GetCommentsResponse> {
    return fetchFigma<GetCommentsResponse>(
      new URL(`https://api.figma.com/v1/files/${this.fileKey}/comments`),
      this.accessToken,
    );
  }
}

async function fetchFigma<T>(url: URL, accessToken: string): Promise<T> {
  const startedAt = Date.now();
  const response = await fetch(url, {
    headers: {
      "X-Figma-Token": accessToken,
    },
  });
  console.log(
    `${new Date().toISOString()} figma api ${url.pathname}${url.search} -> ${response.status} in ${Date.now() - startedAt}ms`,
  );

  if (!response.ok) {
    throw new Error(
      `Figma API request failed: ${response.status} ${response.statusText}`,
    );
  }

  return response.json() as Promise<T>;
}
