import { createServer, type IncomingMessage } from "node:http";
import type { Pool } from "pg";
import { z } from "zod";
import type { Config } from "./config.js";
import { seed } from "./demo/seed.js";
import type { Reader } from "./github/client.js";
import type { Repo } from "./rules/model.js";

type Entry = Repo & { automatic: boolean };
type Selection = { revision: number; ids: string[] | null };
export const selectionSchema = z
  .object({
    scope: z.string(),
    revision: z.number().int().nonnegative(),
    ids: z
      .array(z.string().regex(/^-?[1-9]\d{0,17}$/))
      .max(5000)
      .nullable(),
  })
  .strict();

export async function catalog(
  api: Reader | undefined,
  c: Config,
  archived = new Set<string>(),
) {
  if (!api) return seed().map(({ repo }) => ({ ...repo, automatic: true }));
  const entries = new Map<number, Entry>();
  const allowed = new Set(c.REPO_ALLOWLIST.map((n) => n.toLowerCase()));
  for await (const r of api.pages<
    Repo & { archived: boolean; topics?: string[] }
  >("/orgs/" + encodeURIComponent(c.GITHUB_ORG) + "/repos")) {
    if (r.full_name.split("/")[0].toLowerCase() !== c.GITHUB_ORG.toLowerCase())
      continue;
    if (r.archived) {
      archived.add(String(r.id));
      continue;
    }
    const automatic = c.REPO_TOPIC
      ? !!r.topics?.includes(c.REPO_TOPIC)
      : allowed.has(r.full_name.toLowerCase());
    entries.set(r.id, {
      id: r.id,
      full_name: r.full_name,
      html_url: r.html_url,
      default_branch: r.default_branch,
      automatic,
    });
  }
  return [...entries.values()].sort((a, b) =>
    a.full_name.localeCompare(b.full_name),
  );
}

export async function selectedRepos(
  api: Reader,
  c: Config,
  wanted: Set<string>,
) {
  if (!wanted.size) return { repos: [], missing: [] };
  const archived = new Set<string>();
  const available = await catalog(api, c, archived);
  const repos = available.filter((r) => wanted.has(String(r.id)));
  const found = new Set(repos.map((r) => String(r.id)));
  return {
    repos,
    missing: [...wanted].filter((id) => !found.has(id) && !archived.has(id)),
  };
}

export function schedule(run: () => Promise<void>, interval: number) {
  let running = false,
    pending = false,
    timer: NodeJS.Timeout | undefined;
  async function drain() {
    running = true;
    try {
      do {
        pending = false;
        await run();
      } while (pending);
    } finally {
      running = false;
      timer = setTimeout(request, interval);
    }
  }
  function request() {
    clearTimeout(timer);
    if (running) pending = true;
    else
      void drain().catch(() => {
        console.error(
          JSON.stringify({
            level: "error",
            msg: "Falha ao registrar coleta",
            repo: null,
            durationMs: 0,
          }),
        );
      });
  }
  return { request, busy: () => running };
}

export function preferences(pool: Pool, c: Config) {
  const scope =
    c.MODE === "github" ? "github:" + c.GITHUB_ORG.toLowerCase() : "demo";
  async function read(): Promise<Selection> {
    const { rows } = await pool.query<Selection>(
      "select revision,ids::text[] as ids from monitoring_selection where scope=$1",
      [scope],
    );
    return rows[0] ?? { revision: 0, ids: null };
  }
  async function update(revision: number, ids: string[] | null) {
    const result =
      revision === 0
        ? await pool.query(
            "insert into monitoring_selection(scope,revision,ids) values ($1,1,$2) on conflict do nothing",
            [scope, ids],
          )
        : await pool.query(
            "update monitoring_selection set revision=revision+1,ids=$2,updated_at=now() where scope=$1 and revision=$3",
            [scope, ids, revision],
          );
    return result.rowCount === 1;
  }
  return { scope, read, update };
}

async function authorized(req: IncomingMessage) {
  const cookie = req.headers.cookie;
  if (!cookie) return false;
  const host = process.env.COMBINED_SERVICE
    ? "127.0.0.1"
    : process.env.RAILWAY_ENVIRONMENT_ID
      ? "grafana.railway.internal"
      : "grafana";
  const response = await fetch(`http://${host}:3001/api/user`, {
    headers: { cookie },
    redirect: "error",
    signal: AbortSignal.timeout(5000),
  });
  if (!response.ok) return false;
  const user = (await response.json()) as { isGrafanaAdmin?: boolean };
  return user.isGrafanaAdmin === true;
}

export function management(
  c: Config,
  api: Reader | undefined,
  prefs: ReturnType<typeof preferences>,
  loop: ReturnType<typeof schedule>,
) {
  return createServer(async (req, res) => {
    function reply(code: number, data: unknown) {
      res.writeHead(code, {
        "Content-Type": "application/json",
        "Cache-Control": "no-store",
        "X-Content-Type-Options": "nosniff",
      });
      res.end(JSON.stringify(data));
    }
    try {
      if (!(await authorized(req)))
        return reply(403, {
          error: "Entre com uma conta administradora do Grafana.",
        });
      if (req.url === "/infra-api/status" && req.method === "GET")
        return reply(200, { busy: loop.busy() });
      if (req.url !== "/infra-api/repositories") return reply(404, {});
      if (req.method === "GET") {
        const items = await catalog(api, c);
        const { revision, ids } = await prefs.read();
        const checked = new Set(ids);
        return reply(200, {
          scope: prefs.scope,
          revision,
          automatic: ids === null,
          org: api ? c.GITHUB_ORG : "demo",
          interval: c.INTERVAL_MINUTES,
          missing:
            ids?.filter((id) => !items.some((r) => String(r.id) === id)) ?? [],
          items: items.map((r) => ({
            id: String(r.id),
            name: r.full_name,
            branch: r.default_branch,
            selected: ids === null ? r.automatic : checked.has(String(r.id)),
          })),
        });
      }
      if (req.method !== "PUT") return reply(405, {});
      if (
        !req.headers.origin ||
        !["https://" + req.headers.host, "http://" + req.headers.host].includes(
          req.headers.origin,
        ) ||
        req.headers["content-type"] !== "application/json" ||
        req.headers["x-infra"] !== "selection"
      )
        return reply(403, { error: "Origem inválida." });
      let body = "";
      for await (const chunk of req) {
        body += chunk;
        if (body.length > 131072) return reply(413, {});
      }
      const input = selectionSchema.safeParse(JSON.parse(body || "null"));
      if (!input.success || input.data.scope !== prefs.scope)
        return reply(400, { error: "Seleção inválida. Reabra a lista." });
      const { ids, revision } = input.data;
      if (ids?.length) {
        const available = new Set(
          (await catalog(api, c)).map((r) => String(r.id)),
        );
        if (ids.some((id) => !available.has(id)))
          return reply(422, {
            error:
              "A lista mudou. Reabra a tela para atualizar os repositórios disponíveis.",
          });
      }
      if (!(await prefs.update(revision, ids && [...new Set(ids)])))
        return reply(409, {
          error:
            "Outra pessoa alterou a seleção. Reabra a tela para atualizar.",
        });
      loop.request();
      return reply(202, { busy: true });
    } catch (e) {
      return e instanceof SyntaxError
        ? reply(400, { error: "Dados inválidos." })
        : reply(503, {
            error:
              "Falha ao consultar a organização ou o banco. Confira o token e as permissões do coletor.",
          });
    }
  });
}
