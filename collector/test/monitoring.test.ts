import { expect, it, vi } from "vitest";
import {
  catalog,
  selectedRepos,
  schedule,
  selectionSchema,
} from "../src/monitoring.js";
import { schema } from "../src/config.js";
import { Github } from "../src/github/client.js";
const config = schema.parse({
  MODE: "github",
  GITHUB_ORG: "org",
  GITHUB_TOKEN: "fixture",
  DATABASE_URL: "postgres://db/test",
  GRAFANA_READER_PASSWORD: "fixture",
  REPO_TOPIC: "citi-projeto",
});
const row = (id: number) => ({
  id,
  full_name: "org/p" + id,
  default_branch: "main",
  html_url: "https://github.com/org/p" + id,
  topics: id === 1 ? ["citi-projeto"] : [],
  archived: false,
});
it("lista a organização paginada, preserva o topic inicial e exclui arquivados e outras organizações", async () => {
  const fetch = vi.fn().mockImplementation(async (url: string) => {
    const first = new URL(url).searchParams.get("page") === "1";
    const headers = new Headers({ "content-type": "application/json" });
    if (first)
      headers.set(
        "link",
        '<https://api.github.com/orgs/org/repos?page=2>; rel="next"',
      );
    return new Response(
      JSON.stringify(
        first
          ? [row(1), { ...row(2), archived: true }]
          : [row(3), { ...row(4), full_name: "other/out" }],
      ),
      { headers },
    );
  });
  vi.stubGlobal("fetch", fetch);
  try {
    const api = new Github("fixture");
    const all = await catalog(api, config);
    expect(all.map((r) => [r.id, r.automatic])).toEqual([
      [1, true],
      [3, false],
    ]);
    const manual = await selectedRepos(api, config, new Set(["2", "3", "5"]));
    expect(manual.repos.map((r) => r.id)).toEqual([3]);
    expect(manual.missing).toEqual(["5"]);
    expect(fetch).toHaveBeenCalledTimes(4);
  } finally {
    vi.unstubAllGlobals();
  }
});
it("a pausa não consulta o GitHub e a demo fica separada", async () => {
  const api = new Github("fixture");
  const pages = vi.spyOn(api, "pages");
  expect((await selectedRepos(api, config, new Set())).repos).toEqual([]);
  expect(pages).not.toHaveBeenCalled();
  const demo = await catalog(undefined, { ...config, MODE: "demo" });
  expect(demo).toHaveLength(8);
  expect(demo.every((r) => r.id < 0 && r.automatic)).toBe(true);
});
it("aceita IDs, pausa e restauração sem aceitar caminhos arbitrários", () => {
  for (const ids of [["12", "33"], [], null])
    expect(
      selectionSchema.safeParse({ ids, scope: "demo", revision: 1 }).success,
    ).toBe(true);
  expect(
    selectionSchema.safeParse({
      ids: ["other/repo"],
      scope: "demo",
      revision: 1,
    }).success,
  ).toBe(false);
});
it("agrupa alterações durante a coleta e mantém o intervalo sem sobreposição", async () => {
  vi.useFakeTimers();
  try {
    let concurrent = 0;
    const run = vi.fn(async () => {
      expect(++concurrent).toBe(1);
      await new Promise((r) => setTimeout(r, 50));
      concurrent--;
    });
    const loop = schedule(run, 1000);
    loop.request();
    loop.request();
    loop.request();
    expect(loop.busy()).toBe(true);
    await vi.advanceTimersByTimeAsync(100);
    expect(loop.busy()).toBe(false);
    expect(run).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(1050);
    expect(run).toHaveBeenCalledTimes(3);
  } finally {
    vi.useRealTimers();
  }
});
