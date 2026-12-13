// Executar com Node 20 e as variáveis do arquivo .env.
import assert from "node:assert/strict";
const { GRAFANA_PORT = "3000", VIEWER_PASSWORD, MODE } = process.env;
assert.equal(MODE, "demo");
const auth = Buffer.from("viewer:" + VIEWER_PASSWORD).toString("base64");
async function api(path, data) {
  const response = await fetch(
    "http://127.0.0.1:" + GRAFANA_PORT + "/api/" + path,
    {
      method: data ? "POST" : "GET",
      headers: {
        Authorization: "Basic " + auth,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(data),
    },
  );
  assert.ok(response.ok, path + " HTTP " + response.status);
  return response.json();
}
assert.equal((await api("user/orgs"))[0].role, "Viewer");
assert.match((await api("dashboards/home")).redirectUri, /infra-citi/);
const { dashboard } = await api("dashboards/uid/infra-citi");
async function query(target, filter) {
  const rawSql = target.rawSql.replace("${projeto:sqlstring}", filter);
  const { results } = await api("ds/query", {
    from: "now-60d/d",
    to: "now",
    queries: [{ ...target, rawSql }],
  });
  assert.ok(!results.A.error, results.A.error);
  return results.A.frames[0].data.values;
}
const [, ...targets] = dashboard.panels.map((p) => p.targets?.[0]);
const repos = (
  await query({ ...targets[0], rawSql: dashboard.templating.list[0].query })
)[0];
assert.equal(repos.length, 8);
const filter = repos.map((name) => "'" + name + "'").join(",");
const data = await Promise.all(targets.map((t) => query(t, filter)));
assert.deepEqual(
  data.slice(0, 4).map((d) => d[0][0]),
  [75, 63, 25, 8],
);
assert.equal(data[4][0].length, 8);
assert.deepEqual([...new Set(data[4][4])], [0, 1, 2, 3]);
assert.ok(data[5][0].length >= 60);
assert.equal(data[6][1][0], "OK");
assert.equal((await query(targets[4], "'demo/projeto-portal'"))[0].length, 1);
console.log(
  "Demo validada com viewer, 8 projetos, 4 indicadores, filtro, histórico e coleta.",
);
