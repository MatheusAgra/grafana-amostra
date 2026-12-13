import { readFileSync } from "node:fs";
import { expect, it, describe, vi } from "vitest";
import { schema } from "../src/config.js";
import { deploy, workflow, triggers } from "../src/rules/workflow-parser.js";
import { day, level, check } from "../src/rules/model.js";
import { d1 } from "../src/rules/degrau1.js";
import { d2 } from "../src/rules/degrau2.js";
import { d3 } from "../src/rules/degrau3.js";
import { seed } from "../src/demo/seed.js";
import { Github, type Reader } from "../src/github/client.js";
import { discover, evaluate } from "../src/github/evaluate.js";
import { publicUrl, health } from "../src/github/health.js";
const read = (p: string) => readFileSync(p, "utf8");
const fixture = (name: string) => read("test/fixtures/" + name + ".yml");
const pipeline = workflow("a.yml", fixture("pipeline"));
const unsafe = workflow("b.yaml", fixture("unsafe"));
const now = new Date("2026-12-01");
const repo = {
  id: 42,
  full_name: "org/repo",
  default_branch: "trunk",
  html_url: "https://github.com/org/repo",
};
const env = {
  MODE: "github",
  GITHUB_ORG: "org",
  GITHUB_TOKEN: "fixture",
  REPO_TOPIC: "projeto",
  DATABASE_URL: "postgres://db/test",
  GRAFANA_READER_PASSWORD: "fixture",
  HEALTHCHECK_ENABLED: "false",
};
const config = schema.parse(env);
const forbidden = () => {
  throw Object.assign(Error(), { status: 403 });
};
function fake(files: Record<string, string>, deny = "", old = false): Reader {
  const time = new Date(+now - (old ? 31 : 1) * day).toISOString();
  return {
    async get<T>(path: string) {
      if (deny && path.includes(deny)) forbidden();
      const file = path.split("/contents/")[1]?.split("?")[0];
      if (file)
        return {
          encoding: "base64",
          content: Buffer.from(files[file]).toString("base64"),
        } as T;
      if (path.includes("/git/trees/"))
        return {
          tree: Object.keys(files).map((path) => ({ type: "blob", path })),
        } as T;
      if (path.endsWith("/protection")) return {} as T;
      if (path.includes("/rules/"))
        return [{ type: "required_status_checks" }] as T;
      if (path.includes("/runs?"))
        return {
          workflow_runs: [
            { conclusion: "success", created_at: time, updated_at: time },
          ],
        } as T;
      if (path.includes("/statuses")) return [{ state: "success" }] as T;
      throw Error(path);
    },
    async *pages<T>(path: string) {
      if (deny && path.includes(deny)) forbidden();
      if (path.includes("/orgs/")) {
        yield { ...repo, topics: ["projeto"] } as T;
        yield { ...repo, topics: ["projeto"], archived: true } as T;
        yield { ...repo, topics: ["outro"] } as T;
      } else yield { id: 1, environment: "staging", created_at: time } as T;
    },
  };
}
const files = { ".github/workflows/main.yaml": pipeline.text };
const score = async (api: Reader, r = repo) =>
  (await evaluate(api, config, r, now)).checks.map((c) => c.status);
describe("Leitura de workflows", () => {
  it("respeita filtros, exclusões e eventos sem filtro", () => {
    expect(triggers(pipeline, "pull_request_target", "release/1")).toBe(false);
    expect(triggers(pipeline, "push", "main")).toBe(false);
    expect(triggers(pipeline, "workflow_dispatch", "")).toBe(true);
    for (const event of ["push", "pull_request"])
      expect(triggers(unsafe, event, "main")).toBe(true);
    expect(
      triggers(workflow("", "on: {push: {tags: [v1]}}"), "push", "main"),
    ).toBe(false);
    expect(
      triggers(
        workflow("", "on: {push: {branches-ignore: [main]}}"),
        "push",
        "main",
      ),
    ).toBe(false);
  });
  it("aceita needs simples, lista e passos em ordem", () => {
    expect(deploy(pipeline)).toBe(true);
    expect(deploy(workflow("", pipeline.text.replace("[test]", "test")))).toBe(
      true,
    );
    expect(deploy(unsafe)).toBe(false);
    expect(
      deploy(workflow("", unsafe.text.replace("npm ci", "npm test"))),
    ).toBe(true);
  });
});
describe("Coleta", () => {
  it("filtra por topic e exclui arquivados", async () =>
    expect((await discover(fake({}), config)).repos).toHaveLength(1));
  it("exige credenciais e permite começar com a lista vazia", () => {
    for (const key of ["GITHUB_TOKEN", "GITHUB_ORG"])
      expect(schema.safeParse({ ...env, [key]: "" }).success).toBe(false);
    expect(schema.safeParse({ ...env, REPO_TOPIC: "" }).success).toBe(true);
    expect(
      schema.safeParse({ ...env, REPO_TOPIC: "", REPO_ALLOWLIST: "outra/repo" })
        .success,
    ).toBe(false);
    expect(
      schema.safeParse({ ...env, MODE: "demo", GITHUB_TOKEN: "" }).success,
    ).toBe(true);
  });
  it("sem workflow", async () =>
    expect(await score(fake({}))).toEqual(Array(3).fill("NAO_CUMPRE")));
  it("sem permissão para ler arquivos", async () =>
    expect(await score(fake(files, "/contents/"))).toEqual(
      Array(3).fill("SEM_DADOS"),
    ));
  it("403 de deployments afeta somente stage", async () =>
    expect(await score(fake(files, "/deployments"))).toEqual([
      "CUMPRE",
      "SEM_DADOS",
      "PARCIAL",
    ]));
  it("execuções e deployments antigos", async () =>
    expect(await score(fake(files, "", true))).toEqual(
      Array(3).fill("PARCIAL"),
    ));
  it("usa os workflows reais com proteção, CI e deployment simulados", async () => {
    const own = Object.fromEntries(
      ["ci", "deploy-stage", "deploy-production"].map((n) => {
        const p = ".github/workflows/" + n + ".yml";
        return [p, read("../" + p)];
      }),
    );
    expect(await score(fake(own), { ...repo, default_branch: "main" })).toEqual(
      Array(3).fill("CUMPRE"),
    );
  });
  it("ETag, 304 e saldo de API", async () => {
    const fetch = vi
      .fn()
      .mockResolvedValueOnce(
        new Response('{"id":42}', {
          headers: { etag: '"v1"', "content-type": "application/json" },
        }),
      )
      .mockResolvedValueOnce(
        new Response(null, {
          status: 304,
          headers: { "x-ratelimit-remaining": "99" },
        }),
      );
    vi.stubGlobal("fetch", fetch);
    try {
      const api = new Github("fixture");
      await api.get("/repos/org/repo");
      expect(await api.get("/repos/org/repo")).toEqual({ id: 42 });
      expect(fetch.mock.calls[1][1].headers["if-none-match"]).toBe('"v1"');
      expect(api.remaining).toBe(99);
    } finally {
      vi.unstubAllGlobals();
    }
  });
  it("não consulta endereços internos ou com credenciais", async () => {
    expect(publicUrl("https://user:pass@example.com")).toBeUndefined();
    expect(await health("http://127.0.0.1")).toBeUndefined();
  });
});
describe("Critérios", () => {
  it("distingue proteção desconhecida de falta de CI", () => {
    expect(d1(true, undefined, true).status).toBe("PARCIAL");
    expect(d1(true, true, undefined).status).toBe("SEM_DADOS");
    expect(d1(true, false, true).reason).toContain("merge");
  });
  it("exige testes e registro de sucesso", () => {
    expect(d2(false, "success").status).toBe("PARCIAL");
    expect(d2(true, "missing").status).toBe("PARCIAL");
  });
  it("exige 300 caracteres e orientações de volta", () => {
    for (const [n, status] of [
      [299, "NAO_CUMPRE"],
      [300, "CUMPRE"],
    ] as const)
      expect(d3([], ["health e versão anterior".padEnd(n)], []).status).toBe(
        status,
      );
  });
  it.each([0, 1, 2, 3])("nível consecutivo %i", (n) => {
    expect(
      level([0, 1, 2].map((i) => check(i === n ? "PARCIAL" : "CUMPRE", ""))),
    ).toBe(n);
  });
  it("oito projetos, evolução, falha de leitura e stage fora", () => {
    const rows = seed();
    expect(rows).toHaveLength(8);
    expect(new Set(rows.map((r) => level(r.checks)))).toEqual(
      new Set([0, 1, 2, 3]),
    );
    expect(
      rows.some((r) => r.up === false && r.checks[1].status === "CUMPRE"),
    ).toBe(true);
    expect(rows.some((r) => r.checks[0].status === "SEM_DADOS")).toBe(true);
    expect(seed(59).every((r) => level(r.checks) < 2)).toBe(true);
  });
});
