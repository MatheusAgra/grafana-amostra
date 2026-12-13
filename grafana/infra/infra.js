import { createManager } from "./monitor.js?v=2";
const $ = (s) => document.querySelector(s);
const all = (s) => [...document.querySelectorAll(s)];
const icon = (name) =>
  `<svg class="icon" aria-hidden="true"><use href="icons.svg#${name}"/></svg>`;
const escapeHTML = (s) =>
  String(s ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
const steps = ["CI em PRs", "Deploy em stage", "Produção"];
const nav = [
  ["inicio", "layout-grid", "Visão geral"],
  ["projetos", "folders", "Projetos"],
  ["evolucao", "chart-no-axes-combined", "Evolução"],
  ["coletor", "activity", "Coletor"],
  ["repositorios", "folder-git-2", "Repositórios"],
];
const statuses = {
  CUMPRE: ["good", "circle-check", "Cumpre"],
  NAO_CUMPRE: ["bad", "circle-x", "Não cumpre"],
  PARCIAL: ["warn", "circle-dashed", "Parcial"],
  SEM_DADOS: ["na", "circle-help", "Sem dados"],
};
const symbols = {
  agenda: ["calendar-days", "#af93ff"],
  recibos: ["receipt-text", "#59b0ff"],
  portal: ["panels-top-left", "#3dd8b2"],
  eventos: ["tickets", "#fd9b67"],
  catalogo: ["package", "#f3c65d"],
  reservas: ["calendar-check", "#ea92d4"],
  biblioteca: ["library", "#8ba4ff"],
  oficinas: ["wrench", "#68d387"],
};
const date = (t, time = true) =>
  new Date(t).toLocaleString("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    ...(time ? { hour: "2-digit", minute: "2-digit" } : { timeZone: "UTC" }),
  });
let projects = [],
  historyRows = [],
  runs = [],
  selected = new Set(),
  user;
const filtered = () =>
  projects.filter((p) => !selected.size || selected.has(p.id));
const badge = (status, index) => {
  const [style, symbol, label] = statuses[status];
  return `<span class="badge ${style}" data-step="D${index + 1}">${icon(symbol)}${label}</span>`;
};
const stage = (p) =>
  p.up == null
    ? '<span class="stage na">—</span>'
    : `<span class="stage ${p.up ? "good" : "bad"}"><i class="dot"></i>${p.up ? "No ar" : "Fora do ar"}</span>`;
for (const el of all("[data-icon]")) el.outerHTML = icon(el.dataset.icon);
for (const el of all(".brand"))
  el.innerHTML = '<i aria-hidden="true"></i><strong>Infra</strong>';
$("nav").innerHTML = nav
  .map(([id, symbol, label]) => `<a href="#${id}">${icon(symbol)}${label}</a>`)
  .join("");
function navigate() {
  const id = nav.find((n) => location.hash === "#" + n[0])?.[0] ?? "inicio";
  all("nav a").forEach((a) =>
    a.classList.toggle("active", a.hash === "#" + id),
  );
  const managing = id === "repositorios";
  $("#repositorios").hidden = !managing;
  $("#summary").hidden = managing;
  $(".crumb b").textContent = nav.find((n) => n[0] === id)[2];
  if (managing && user) openManager();
  if (id === "inicio" || managing) window.scrollTo(0, 0);
  else $("#" + id).scrollIntoView({ block: "start" });
}
addEventListener("hashchange", navigate);
$("nav").onclick = (e) => {
  if (e.target.closest("a")?.hash === location.hash) navigate();
};
function login() {
  $("#loading").hidden = $("#app").hidden = true;
  $("#login").hidden = false;
}
$("#login").onsubmit = async (e) => {
  e.preventDefault();
  const f = e.currentTarget;
  const data = Object.fromEntries(new FormData(f));
  f.password.value = "";
  f.querySelector("button").disabled = true;
  try {
    const res = await fetch("/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(data),
    });
    if (!res.ok) throw Error();
    await start();
  } catch {
    $("#login p[role]").textContent =
      "Não foi possível entrar. Confira suas credenciais e tente novamente.";
  } finally {
    f.querySelector("button").disabled = false;
  }
};
async function load() {
  if ($("#refresh").disabled) return;
  $("#refresh").disabled = true;
  try {
    const queries = [
      "select r.id::text id, full_name as name,html_url as url,default_branch as branch,d1_status,d2_status,d3_status,d1_reason,d2_reason,d3_reason,nivel_padrao as level,stage_up as up,evaluated_at as evaluated from repos r join checks_current c on r.id=c.repo_id order by nivel_padrao,full_name",
      "select distinct on(h.repo_id,date_trunc('day',h.evaluated_at)) h.repo_id::text id, date_trunc('day',h.evaluated_at) as day, h.nivel_padrao as level from checks_history h join checks_current c on h.repo_id=c.repo_id where h.evaluated_at>=now()-interval '180 days' order by h.repo_id,date_trunc('day',h.evaluated_at),h.evaluated_at desc",
      "select started_at as started,finished_at as finished,ok,rate_limit_remaining as remaining,error,repos_count as total from collector_runs order by started_at desc limit 6",
    ].map((rawSql, i) => ({
      refId: String(i),
      datasource: { uid: "scorecard", type: "grafana-postgresql-datasource" },
      format: "table",
      rawQuery: true,
      rawSql,
    }));
    const res = await fetch("/api/ds/query", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ queries, from: "now-180d", to: "now" }),
    });
    if (res.status === 401) return login();
    if (!res.ok) throw Error();
    const { results } = await res.json();
    const first = $("#app").hidden;
    [projects, historyRows, runs] = queries.map(({ refId }) => {
      const r = results[refId];
      if (r.error) throw Error();
      const f = r.frames[0];
      if (!f) return [];
      return f.data.values[0].map((_, i) =>
        Object.fromEntries(
          f.schema.fields.map(({ name }, k) => [name, f.data.values[k][i]]),
        ),
      );
    });
    selected = new Set(
      [...selected].filter((id) => projects.some((p) => p.id === id)),
    );
    $("#notice").hidden = true;
    $("#loading").hidden = $("#login").hidden = true;
    $("#app").hidden = false;
    render();
    if (first) navigate();
    return runs[0]?.ok;
  } catch {
    $("#loading").hidden = true;
    $("#app").hidden = false;
    $("#notice").hidden = false;
    $("#notice").textContent =
      "Não foi possível atualizar os dados. Confira a conexão com o Grafana e tente novamente.";
  } finally {
    $("#refresh").disabled = false;
  }
}
async function start() {
  try {
    const res = await fetch("/api/user");
    if (!res.ok) return login();
    user = await res.json();
    $("#user").textContent = user.name || user.login;
    all(".avatar").forEach(
      (a) =>
        (a.textContent = (user.name || user.login || "V")[0].toUpperCase()),
    );
    await load();
  } catch {
    login();
  }
}
function render() {
  const rows = filtered();
  const n = rows.length;
  const complete = rows.filter((p) => p.level === 3).length;
  $("#select span").textContent = !selected.size
    ? "Todos os projetos"
    : n === 1
      ? rows[0].name
      : n + " projetos";
  $("#menu").innerHTML =
    "<button>Todos os projetos</button>" +
    projects
      .map(
        (p) =>
          `<label><input type="checkbox" value="${p.id}" ${selected.has(p.id) ? "checked" : ""}>${escapeHTML(p.name)}</label>`,
      )
      .join("");
  $("#menu button").onclick = () => {
    selected.clear();
    render();
    toggle(false);
  };
  $("#cards").innerHTML =
    `<div class="box card featured"><div class="metric">Projetos avaliados</div><div class="value">${n}</div><img alt="" src="layers.svg"><p><b>${complete}</b> no nível 3</p></div>` +
    steps
      .map((title, i) => {
        const count = rows.filter(
          (p) => p["d" + (i + 1) + "_status"] === "CUMPRE",
        ).length;
        const pct = n ? Math.round((100 * count) / n) : 0;
        return `<div class="box card"><div class="metric">${title}${icon(["git-pull-request", "rocket", "server"][i])}</div><div class="value">${n ? pct + "<span>%</span>" : "—"}</div><p><b>${count} de ${n}</b> ${n === 1 ? "projeto" : "projetos"}</p><div class="track"><div style="width:${pct}%"></div></div></div>`;
      })
      .join("");
  table();
  chart();
  collector();
  $("#mode").textContent = !projects.length
    ? "Nenhum projeto avaliado"
    : projects[0]?.id.startsWith("-")
      ? "Modo demonstração"
      : "GitHub";
}
function table() {
  const term = $("#search").value.trim().toLowerCase();
  const rows = filtered().filter((p) => p.name.toLowerCase().includes(term));
  $("#count").textContent = rows.length;
  $("#table").innerHTML =
    '<div class="row labels"><span>Projeto</span><span>D1 · CI</span><span>D2 · Stage</span><span>D3 · Produção</span><span>Nível</span><span>Stage</span><span></span></div>' +
    (rows
      .map((p) => {
        const [org, name] = p.name.split("/");
        const [glyph, color] = Object.getOwnPropertyDescriptor(
          symbols,
          name.replace(/^projeto-/, ""),
        )?.value || ["folder-git-2", "#6dce98"];
        const short = org === "demo" ? name : p.name;
        return `<button class="row" data-id="${p.id}"><span class="repo" title="${escapeHTML(p.name)}"><i class="repoIcon" style="color:${color}">${icon(glyph)}</i><span>${escapeHTML(short)}</span></span>
 ${steps.map((s, i) => `<span class="state" aria-label="${s}" title="${escapeHTML(p["d" + (i + 1) + "_reason"])}">${badge(p["d" + (i + 1) + "_status"], i)}</span>`).join("")}
 <span class="ratio"><span class="bars">${steps.map((_, i) => `<i class="${p.level > i ? "on" : ""}"></i>`).join("")}</span>${p.level}/3</span>${stage(p)}<span class="go">${icon("arrow-right")}</span></button>`;
      })
      .join("") || '<div class="empty">Nenhum projeto encontrado.</div>');
}
function modal(content) {
  $("article").innerHTML = content;
  $("dialog").showModal();
}
$("dialog").onclick = (e) => {
  if (e.target === $("dialog")) $("dialog").close();
};
$("#table").onclick = (e) => {
  const p = projects.find(
    (p) => p.id === e.target.closest("button")?.dataset.id,
  );
  if (!p) return;
  modal(
    `<small>Nível ${p.level} de 3</small><h2>${escapeHTML(p.name)}</h2><p>Branch ${escapeHTML(p.branch)} · Avaliado em ${date(p.evaluated)}</p>` +
      steps
        .map(
          (s, i) =>
            `<div class="detail"><h3>${i + 1}. ${s}${badge(p["d" + (i + 1) + "_status"], i)}</h3><p>${escapeHTML(p["d" + (i + 1) + "_reason"])}</p></div>`,
        )
        .join("") +
      `<div class="detail"><h3>Stage ${p.up == null ? '<span class="stage na">Não verificado</span>' : stage(p)}</h3></div>` +
      (p.id.startsWith("-")
        ? "<p>Projeto fictício da demonstração.</p>"
        : `<a href="https://github.com/${escapeHTML(p.name)}" target="_blank" rel="noopener">Abrir no GitHub ${icon("external-link")}</a>`),
  );
};
function guide() {
  modal(
    `<small>Padrão de Infra</small><h2>Os três degraus de CI/CD</h2><p>O nível conta os degraus cumpridos em sequência, a partir do primeiro.</p>` +
      [
        "Execute lint, testes e build nos pull requests. Exija checks na branch padrão e mantenha um sucesso recente entre as últimas 20 execuções.",
        "Após o merge, aguarde os testes antes de publicar e registre o sucesso do deployment de stage. A disponibilidade é informativa.",
        "Use um workflow manual de produção ou um guia com pelo menos 300 caracteres. Explique como verificar a saúde da aplicação e voltar à versão anterior.",
      ]
        .map(
          (s, i) =>
            `<div class="detail"><h3>${i + 1}. ${steps[i]}</h3><p>${s}</p></div>`,
        )
        .join("") +
      "<p>Sem dados indica falha de leitura ou permissão insuficiente.</p>",
  );
}
all("[data-guide]").forEach((b) => (b.onclick = guide));
$("#profile").onclick = () => {
  modal(
    `<small>Conta do Grafana</small><h2>${escapeHTML(user.name || user.login)}</h2><button id="help">${icon("book-open")}Guia do padrão</button><a href="/d/infra-citi/painel">${icon("external-link")} Grafana</a><a href="/logout">${icon("log-out")} Sair</a>`,
  );
  $("#help").onclick = guide;
};
function collector() {
  const last = runs[0];
  if (!last) {
    $("#runs").textContent = "Aguardando a primeira coleta.";
    return;
  }
  const style = last.ok == null ? "warn" : last.ok ? "good" : "bad";
  const mins = Math.max(0, Math.floor((Date.now() - last.started) / 60000));
  $("#updated").innerHTML =
    `<i class="dot ${style}"></i>` +
    (last.ok == null
      ? "Coletando…"
      : !last.ok
        ? "Erro na coleta"
        : mins < 1
          ? "Atualizado agora"
          : "Atualizado há " +
            (mins < 60 ? mins + " min" : Math.floor(mins / 60) + " h"));
  $("#runs").innerHTML =
    `<span class="badge ${style}">${icon(last.ok ? "circle-check" : "activity")}${last.ok == null ? "Em andamento" : last.ok ? "Coleta concluída" : "Erro na coleta"}</span>
 <div>Última coleta <b>${date(last.started)}</b></div><div>Projetos avaliados <b>${last.total ?? "—"}</b></div><div>Requisições restantes <b>${last.remaining ?? "—"}</b></div>` +
    (last.error ? `<p>${escapeHTML(last.error)}</p>` : "");
}
function chart() {
  const cutoff = Date.now() - Number($("#period").value) * 86400000;
  const days = new Map();
  for (const h of historyRows) {
    if (h.day < cutoff || (selected.size && !selected.has(h.id))) continue;
    if (!days.has(h.day)) days.set(h.day, [0, 0, 0, 0]);
    days.get(h.day)[h.level]++;
  }
  const times = [...days.keys()].sort((a, b) => a - b);
  if (!times.length) {
    $("#chart").innerHTML =
      '<p class="empty">Sem avaliações neste período.</p>';
    return;
  }
  const colors = ["#949fa9", "#fab219", "#609eff", "#2ddb60"];
  const width = Math.min(740, Math.max(290, $("#chart").clientWidth - 44));
  const span = width - 70;
  const x = (t) =>
    48 + (span * (t - times[0])) / (times.at(-1) - times[0] || 1);
  const pct = (t, i) =>
    (100 * days.get(t)[i]) / days.get(t).reduce((a, b) => a + b);
  const y = (p) => 161 - 1.5 * p;
  const ticks = times.filter(
    (_, i) =>
      i % Math.ceil(times.length / Math.min(7, Math.floor(span / 54))) === 0,
  );
  $("#chart").innerHTML =
    `<svg viewBox="0 0 ${width} 204" font-size="12" fill="#99a2ad" role="img" aria-label="Percentual de projetos por nível a cada dia">
 ${[0, 25, 50, 75, 100].map((p) => `<path d="M48 ${y(p)}H${width - 22}" stroke="#25292c"/><text x="38" y="${y(p) + 4}" text-anchor="end">${p}%</text>`).join("")}
 ${ticks.map((t) => `<text x="${x(t)}" y="186" text-anchor="middle">${date(t, false)}</text>`).join("")}
 ${colors.map((c, i) => `<polyline fill="none" stroke="${c}" stroke-width="2.6" stroke-linejoin="round" points="${times.map((t) => x(t) + "," + y(pct(t, i))).join(" ")}"/><circle cx="${x(times.at(-1))}" cy="${y(pct(times.at(-1), i))}" r="3.5" fill="${c}"/>`).join("")}
 ${times.map((t) => `<rect x="${x(t) - span / 2 / times.length}" y="0" width="${span / times.length}" height="165" fill="transparent"><title>${date(t, false)} · ${colors.map((_, i) => "Nível " + i + " — " + Math.round(pct(t, i)) + "%").join(" · ")}</title></rect>`).join("")}</svg>
 <div class="legend">${colors.map((c, i) => `<span><i class="dot" style="color:${c}"></i>Nível ${i}</span>`).join("")}</div>`;
}
function toggle(open) {
  $("#menu").hidden = !open;
  $("#select").setAttribute("aria-expanded", String(open));
}
$("#select").onclick = () => toggle($("#menu").hidden);
$("#menu").onchange = (e) => {
  const scroll = $("#menu").scrollTop;
  if (e.target.checked) selected.add(e.target.value);
  else selected.delete(e.target.value);
  render();
  $("#menu").scrollTop = scroll;
  $('#menu input[value="' + e.target.value + '"]')?.focus();
};
document.addEventListener("click", (e) => {
  if (!e.target.closest(".filter") && e.target.isConnected) toggle(false);
});
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape") toggle(false);
});
$("#search").oninput = table;
$("#period").onchange = chart;
let chartWidth = 0;
new ResizeObserver(([entry]) => {
  if (chartWidth !== entry.contentRect.width) {
    chartWidth = entry.contentRect.width;
    if (chartWidth) chart();
  }
}).observe($("#chart"));
const manager = createManager({
  $,
  icon,
  escapeHTML,
  onSaved: async () => {
    selected.clear();
    $("#search").value = "";
    return load();
  },
});
function openManager() {
  manager.open(user.isGrafanaAdmin === true, projects);
}
$("#refresh").onclick = () =>
  location.hash === "#repositorios" ? openManager() : load();
setInterval(() => {
  if (!document.hidden && !$("#app").hidden && $("#menu").hidden) load();
}, 60000);
start();
