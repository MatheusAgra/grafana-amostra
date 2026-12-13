import { Octokit } from "@octokit/rest";
import { retry } from "@octokit/plugin-retry";
import { throttling } from "@octokit/plugin-throttling";
const API = Octokit.plugin(retry, throttling);
type Page = { data: unknown; more: boolean; etag?: string };
export interface Reader {
  get<T>(path: string): Promise<T>;
  pages<T>(path: string): AsyncIterable<T>;
}
export class Github implements Reader {
  private api;
  private cache = new Map<string, Page>();
  remaining?: number;
  constructor(token: string) {
    const again = (
      seconds: number,
      _opts: unknown,
      _octokit: unknown,
      count: number,
    ) => seconds <= 60 && count < 1;
    this.api = new API({
      auth: token,
      request: { timeout: 15000 },
      log: { debug() {}, info() {}, warn() {}, error() {} },
      throttle: { onRateLimit: again, onSecondaryRateLimit: again },
    });
  }
  private async page(path: string) {
    const cached = this.cache.get(path);
    try {
      const { data, headers } = await this.api.request("GET " + path, {
        headers: cached?.etag ? { "if-none-match": cached.etag } : {},
      });
      if (headers["x-ratelimit-remaining"])
        this.remaining = Number(headers["x-ratelimit-remaining"]);
      const page = {
        data,
        more: !!headers.link?.includes('rel="next"'),
        etag: headers.etag,
      };
      if (page.etag && JSON.stringify(data).length < 40000) {
        if (this.cache.size >= 160)
          this.cache.delete(this.cache.keys().next().value!);
        this.cache.set(path, page);
      } else this.cache.delete(path);
      return page;
    } catch (e) {
      const err = e as {
        status: number;
        response?: { headers?: Record<string, string> };
      };
      const left = err.response?.headers?.["x-ratelimit-remaining"];
      if (left) this.remaining = Number(left);
      if (err.status === 304 && cached) return cached;
      throw e;
    }
  }
  async get<T>(path: string) {
    return (await this.page(path)).data as T;
  }
  async *pages<T>(path: string) {
    for (let n = 1; ; n++) {
      const page = await this.page(
        path + (path.includes("?") ? "&" : "?") + "per_page=100&page=" + n,
      );
      yield* page.data as T[];
      if (!page.more) return;
    }
  }
}
