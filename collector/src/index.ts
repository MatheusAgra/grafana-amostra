import pg from "pg";
import {
  preferences,
  schedule,
  management,
  selectedRepos,
} from "./monitoring.js";
import { schema } from "./config.js";
import { migrate, save } from "./db/store.js";
import { seed } from "./demo/seed.js";
import { Github } from "./github/client.js";
import { discover, evaluate, unavailable } from "./github/evaluate.js";
import type { Repo, Result } from "./rules/model.js";
function log(
  level: string,
  msg: string,
  started: number,
  repo: string | null = null,
) {
  console.log(
    JSON.stringify({ level, msg, repo, durationMs: Date.now() - started }),
  );
}
const parsed = schema.safeParse(process.env);
if (!parsed.success) {
  log(
    "error",
    "Configuração inválida em " +
      parsed.error.issues.map((i) => i.path.join(".")).join(", "),
    Date.now(),
  );
  process.exit(1);
}
const config = parsed.data;
const api =
  config.MODE === "github" ? new Github(config.GITHUB_TOKEN) : undefined;
const db = new pg.Client({ connectionString: config.DATABASE_URL });
const pool = new pg.Pool({ connectionString: config.DATABASE_URL, max: 2 });
const prefs = preferences(pool, config);
db.on("error", () => {
  log("error", "Conexão com o banco perdida", Date.now());
  process.exit(1);
});
async function collect() {
  const now = new Date();
  const {
    rows: [{ id }],
  } = await db.query(
    "insert into collector_runs(started_at) values($1) returning id",
    [now],
  );
  let problem: string | null = null;
  let count = 0;
  try {
    const { ids } = await prefs.read();
    const wanted = ids === null ? null : new Set(ids);
    const results: Result[] = api
      ? []
      : seed().filter((r) => !wanted || wanted.has(String(r.repo.id)));
    if (api) {
      api.remaining = undefined;
      const { repos, failures, missing } =
        wanted === null
          ? { ...(await discover(api, config)), missing: [] }
          : { ...(await selectedRepos(api, config, wanted)), failures: [] };
      if (missing.length) {
        problem = "Há repositórios sem acesso. Revise a seleção.";
        const { rows } = await db.query<Repo>(
          "select id::float8 as id,full_name,default_branch,html_url from repos where id=any($1::bigint[])",
          [missing],
        );
        results.push(...rows.map(unavailable));
      }
      for (const name of failures) {
        problem = "Não foi possível consultar um ou mais repositórios";
        log("warn", problem, +now, name);
        const { rows } = await db.query<Repo>(
          "select id::float8 as id,full_name,default_branch,html_url from repos where lower(full_name)=lower($1) and id>0",
          [name],
        );
        if (rows[0]) results.push(unavailable(rows[0]));
      }
      for (const repo of repos) {
        const start = Date.now();
        const result = await evaluate(api, config, repo, now).catch(() =>
          unavailable(repo),
        );
        const failed = result.checks.some((c) => c.status === "SEM_DADOS");
        if (failed) problem = "Falha parcial na leitura do GitHub";
        log(
          failed ? "warn" : "info",
          failed ? "Dados incompletos" : "Projeto avaliado",
          start,
          repo.full_name,
        );
        results.push(result);
      }
    }
    await save(db, results, now, !api);
    count = results.length;
  } catch {
    problem = "Falha na descoberta ou gravação da coleta";
  }
  await db.query(
    "update collector_runs set finished_at=now(),repos_count=$2,ok=$3,error=$4,rate_limit_remaining=$5 where id=$1",
    [id, count, !problem, problem, api?.remaining],
  );
  log(
    problem ? "error" : "info",
    problem ?? "Coleta concluída: " + count + " projetos",
    +now,
  );
}
async function main() {
  await db.connect();
  if (config.DB_MANAGED_EXTERNALLY === "false")
    await migrate(db, config.GRAFANA_READER_PASSWORD);
  const loop = schedule(collect, config.INTERVAL_MINUTES * 60000);
  management(config, api, prefs, loop).listen(
    8080,
    process.env.COMBINED_SERVICE ? "127.0.0.1" : "0.0.0.0",
  );
  loop.request();
}
main().catch(() => {
  log("error", "Falha no banco ou na inicialização", Date.now());
  process.exit(1);
});
