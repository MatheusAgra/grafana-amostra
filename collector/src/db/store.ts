import { readFile, readdir } from "node:fs/promises";
import { existsSync } from "node:fs";
import type { Client } from "pg";
import { seed } from "../demo/seed.js";
import { level, day, type Result } from "../rules/model.js";
export async function migrate(db: Client, password: string) {
  const dir = existsSync("migrations") ? "migrations" : "../db/migrations";
  await db.query("begin");
  await db.query(
    "create table if not exists migrations (name text primary key)",
  );
  for (const file of (await readdir(dir))
    .filter((n) => /^\d+.*\.sql$/.test(n))
    .sort()) {
    if (
      (await db.query("select 1 from migrations where name=$1", [file]))
        .rowCount
    )
      continue;
    await db.query(await readFile(dir + "/" + file, "utf8"));
    await db.query("insert into migrations values ($1)", [file]);
  }
  await db.query("select set_config('infra.reader',$1,true)", [password]);
  await db.query(
    "do $$ begin execute format('alter role grafana_reader password %L',current_setting('infra.reader')); end $$",
  );
  await db.query("commit");
}
export async function save(
  db: Client,
  results: Result[],
  now: Date,
  demo: boolean,
) {
  await db.query("begin");
  try {
    await db.query("delete from checks_current");
    for (const { repo: r, checks, up, url } of results) {
      await db.query(
        `insert into repos values($1,$2,$3,$4,false,$5) on conflict(id) do update set
 full_name=excluded.full_name, default_branch=excluded.default_branch,html_url=excluded.html_url,last_seen_at=excluded.last_seen_at`,
        [r.id, r.full_name, r.default_branch, r.html_url, now],
      );
      await db.query(
        "insert into checks_current values($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)",
        [
          r.id,
          ...checks.flatMap((c) => [c.status, c.reason]),
          up,
          url,
          level(checks),
          now,
        ],
      );
    }
    if (
      demo &&
      !(await db.query("select 1 from checks_history where repo_id<0 limit 1"))
        .rowCount
    ) {
      for (let n = 59; n > 0; n--)
        for (const { repo, checks } of seed(n)) {
          if (!results.some((r) => r.repo.id === repo.id)) continue;
          await db.query(
            "insert into checks_history(repo_id,d1_status,d2_status,d3_status,nivel_padrao,evaluated_at) values($1,$2,$3,$4,$5,$6)",
            [
              repo.id,
              ...checks.map((c) => c.status),
              level(checks),
              new Date(+now - n * day),
            ],
          );
        }
    }
    await db.query(
      "insert into checks_history(repo_id,d1_status,d2_status,d3_status,nivel_padrao,evaluated_at) select repo_id,d1_status,d2_status,d3_status,nivel_padrao,evaluated_at from checks_current",
    );
    await db.query(
      "delete from checks_history where evaluated_at<now()-interval '180 days'",
    );
    await db.query(
      "delete from collector_runs where started_at<now()-interval '180 days'",
    );
    await db.query("commit");
  } catch (e) {
    await db.query("rollback");
    throw e;
  }
}
