import type { Config } from "../config.js";
import { d1 } from "../rules/degrau1.js";
import { d2, type Stage } from "../rules/degrau2.js";
import { d3 } from "../rules/degrau3.js";
import { unknownCheck, day, type Repo, type Result } from "../rules/model.js";
import {
  deploy,
  triggers,
  workflow,
  type Workflow,
} from "../rules/workflow-parser.js";
import type { Reader } from "./client.js";
import { health, publicUrl } from "./health.js";
const enc = encodeURIComponent;
type Metadata = Repo & { archived: boolean; topics?: string[] };
export async function discover(api: Reader, c: Config) {
  const repos: Repo[] = [];
  const failures: string[] = [];
  if (c.REPO_TOPIC) {
    for await (const r of api.pages<Metadata>(
      "/orgs/" + enc(c.GITHUB_ORG) + "/repos",
    ))
      if (!r.archived && r.topics?.includes(c.REPO_TOPIC)) repos.push(r);
  } else
    for (const name of new Set(c.REPO_ALLOWLIST)) {
      try {
        const r = await api.get<Metadata>("/repos/" + name);
        if (!r.archived && !repos.some((x) => x.id === r.id)) repos.push(r);
      } catch {
        failures.push(name);
      }
    }
  return { repos, failures };
}
async function attempt<T>(fn: () => Promise<T>) {
  try {
    return await fn();
  } catch {
    return undefined;
  }
}
async function protection(api: Reader, base: string, b: string) {
  const classic = await attempt(async () => {
    const { required_status_checks: r } = await api.get<{
      required_status_checks?: { contexts?: string[]; checks?: unknown[] };
    }>(base + "/branches/" + b + "/protection");
    return !!(r?.contexts?.length || r?.checks?.length);
  });
  const rules = await attempt(async () =>
    (await api.get<{ type: string }[]>(base + "/rules/branches/" + b)).some(
      (r) => r.type === "required_status_checks",
    ),
  );
  return classic || rules
    ? true
    : classic === undefined && rules === undefined
      ? undefined
      : false;
}
async function green(
  api: Reader,
  base: string,
  w: Workflow,
  events: string[],
  since: number,
) {
  type Run = { conclusion: string; created_at: string; updated_at: string };
  const runs: Run[] = [];
  for (const event of events) {
    const response = await api.get<{ workflow_runs: Run[] }>(
      base +
        "/actions/workflows/" +
        enc(w.file.split("/").pop()!) +
        "/runs?event=" +
        event +
        "&per_page=20",
    );
    runs.push(...response.workflow_runs);
  }
  return runs
    .sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at))
    .slice(0, 20)
    .some(
      (r) => r.conclusion === "success" && Date.parse(r.updated_at) >= since,
    );
}
async function stage(
  api: Reader,
  base: string,
  c: Config,
  since: number,
  result: Result,
): Promise<Stage> {
  type Deployment = { id: number; environment: string; created_at: string };
  let latest = true;
  for await (const dep of api.pages<Deployment>(base + "/deployments")) {
    if (!c.STAGE_ENV_NAMES.includes(dep.environment)) continue;
    const [s] = await api.get<{ state: string; environment_url?: string }[]>(
      base + "/deployments/" + dep.id + "/statuses?per_page=1",
    );
    if (latest) {
      latest = false;
      result.url = publicUrl(s?.environment_url ?? "");
      if (result.url && c.HEALTHCHECK_ENABLED)
        result.up = await health(result.url);
    }
    const stale = Date.parse(dep.created_at) < since;
    if (s?.state === "success") return stale ? "stale" : "success";
    if (stale) break;
  }
  return "missing";
}
export function unavailable(repo: Repo): Result {
  return { repo, checks: [unknownCheck(), unknownCheck(), unknownCheck()] };
}
export async function evaluate(
  api: Reader,
  c: Config,
  repo: Repo,
  now: Date,
): Promise<Result> {
  const result = unavailable(repo);
  const base = "/repos/" + repo.full_name;
  const branch = repo.default_branch,
    b = enc(branch),
    since = +now - c.STALE_DAYS * day;
  const files = await attempt(async () => {
    const tree = await api.get<{
      truncated: boolean;
      tree: { path: string; type: string }[];
    }>(base + "/git/trees/" + b + "?recursive=1");
    if (tree.truncated) throw Error();
    return tree.tree.filter((f) => f.type === "blob").map((f) => f.path);
  });
  if (!files) return result;
  const read = async (path: string) => {
    const data = await api.get<{ content: string; encoding: string }>(
      base + "/contents/" + path.split("/").map(enc).join("/") + "?ref=" + b,
    );
    if (data.encoding !== "base64") throw Error();
    return Buffer.from(data.content, "base64").toString();
  };
  const workflows = await attempt(async () => {
    const ws: Workflow[] = [];
    for (const file of files.filter((p) =>
      /^\.github\/workflows\/[^/]+\.ya?ml$/i.test(p),
    ))
      ws.push(workflow(file, await read(file)));
    return ws;
  });
  if (!workflows) return result;
  const events = (w: Workflow) =>
    ["pull_request", "pull_request_target"].filter((e) =>
      triggers(w, e, branch),
    );
  const ci = workflows.filter((w) => events(w).length);
  if (!ci.length) result.checks[0] = d1(false);
  else {
    const protectedBranch = await protection(api, base, b);
    let success: boolean | undefined = false;
    for (const w of ci) {
      const ok = await attempt(() => green(api, base, w, events(w), since));
      if (ok) {
        success = true;
        break;
      }
      if (ok === undefined) success = undefined;
    }
    result.checks[0] = d1(true, protectedBranch, success, branch);
  }
  const gates = workflows
    .filter((w) => triggers(w, "push", branch))
    .map(deploy);
  const gate = gates.includes(true)
    ? true
    : gates.includes(false)
      ? false
      : null;
  result.checks[1] = d2(
    gate,
    await attempt(() => stage(api, base, c, since, result)),
    c.STALE_DAYS,
  );
  const guides = await attempt(async () =>
    Promise.all(
      files
        .filter((p) => ["docs/deploy-producao.md", "DEPLOY.md"].includes(p))
        .map(read),
    ),
  );
  if (guides) result.checks[2] = d3(workflows, guides, c.PROD_ENV_NAMES);
  return result;
}
