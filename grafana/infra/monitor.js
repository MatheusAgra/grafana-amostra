// A seleção do coletor é compartilhada. A busca e os filtros do dashboard são locais.
export function createManager({ $, icon, escapeHTML, onSaved }) {
  let data,
    draft,
    original,
    onlyChosen = false,
    saving = false,
    requestId = 0;
  const message = (text, style = "") => {
    $("#message").className = style;
    $("#message").textContent = text;
  };
  async function api(path, body) {
    const res = await fetch(
      "/infra-api/" + path,
      body
        ? {
            method: "PUT",
            headers: {
              "Content-Type": "application/json",
              "X-Infra": "selection",
            },
            body: JSON.stringify(body),
          }
        : { cache: "no-store" },
    );
    const value = await res.json().catch(() => ({}));
    if (!res.ok)
      throw Error(
        value.error ||
          "Não foi possível acessar o coletor. Tente atualizar a lista.",
      );
    return value;
  }
  function visible() {
    const term = $("#repoQuery").value.trim().toLowerCase();
    return data.items.filter(
      (r) =>
        (!onlyChosen || draft.has(r.id)) && r.name.toLowerCase().includes(term),
    );
  }
  function changed() {
    return (
      data.missing?.length ||
      draft.size !== original.size ||
      [...draft].some((id) => !original.has(id))
    );
  }
  function controls() {
    const n = draft.size;
    $("#allRepos span").textContent = data.items.length;
    $("#onlyChosen span").textContent = n;
    $("#allRepos").setAttribute("aria-pressed", String(!onlyChosen));
    $("#onlyChosen").setAttribute("aria-pressed", String(onlyChosen));
    const rows = visible();
    $("#shown").textContent =
      rows.length === 1 ? "1 repositório" : rows.length + " repositórios";
    $("#chooseVisible").hidden = !rows.length || !data.admin;
    $("#chooseVisible").textContent = rows.every((r) => draft.has(r.id))
      ? "Desmarcar resultados"
      : "Selecionar resultados";
    $("#pending").textContent = n === 1 ? "1 selecionado" : n + " selecionados";
    $("#saveSelection").disabled = $("#cancelSelection").disabled =
      saving || !changed();
    $("#automatic").hidden = data.automatic;
    $("#automatic").disabled = saving;
  }
  function state(id) {
    return original.has(id)
      ? draft.has(id)
        ? "Monitorado"
        : "Remover"
      : draft.has(id)
        ? "Adicionar"
        : "Disponível";
  }
  function draw() {
    controls();
    $("#repoList").innerHTML =
      visible()
        .map(
          (r) => `<label class="repoChoice">
 <input type="checkbox" value="${escapeHTML(r.id)}" ${draft.has(r.id) ? "checked" : ""} ${data.admin ? "" : "disabled"}>
 <span class="repoIcon">${icon("folder-git-2")}</span>
 <span class="repoName">${escapeHTML(r.name.split("/").pop())}</span>
 <span class="branch">${icon("git-branch")}${escapeHTML(r.branch)}</span>
 <span class="repoState">${state(r.id)}</span></label>`,
        )
        .join("") || '<div class="empty">Nenhum repositório encontrado.</div>';
  }
  function reset() {
    draft = new Set(original);
    onlyChosen = false;
    $("#repoQuery").value = "";
    draw();
  }
  async function open(admin, projects, force = false) {
    if (saving) return;
    if (
      !force &&
      data?.admin &&
      admin &&
      changed() &&
      !confirm("Descartar as alterações e recarregar a lista?")
    )
      return;
    const id = ++requestId;
    data = null;
    $("#picker").hidden = $("#repoActions").hidden = true;
    $("#source").textContent = "Monitoramento";
    $("#frequency").textContent = "";
    $("#explain").textContent = "Consultando os repositórios…";
    message("");
    try {
      const result = admin
        ? await api("repositories")
        : { items: projects.map((p) => ({ ...p, selected: true })) };
      if (id !== requestId) return;
      data = { ...result, admin };
      original = new Set(data.items.filter((r) => r.selected).map((r) => r.id));
      const demo = data.scope === "demo";
      $("#source").textContent = admin
        ? demo
          ? "Demonstração"
          : data.org
        : "Projetos monitorados";
      $("#frequency").textContent = admin
        ? "A cada " + data.interval + " min"
        : "Somente leitura";
      $("#explain").textContent = admin
        ? demo
          ? "A seleção vale para os projetos fictícios. O GitHub está desconectado."
          : "Escolha os repositórios da organização que o coletor deve avaliar para toda a equipe."
        : "Entre como administrador do Grafana para escolher quais repositórios monitorar.";
      if (data.missing?.length)
        message(
          data.missing.length +
            " repositório(s) sem acesso ou arquivado(s) serão removidos ao salvar.",
          "warn",
        );
      $("#picker").hidden = false;
      $("#repoActions").hidden = !admin;
      $(".repoTabs").hidden = !admin;
      reset();
    } catch (e) {
      if (id !== requestId) return;
      $("#explain").textContent =
        "Use o botão de atualização no topo para tentar novamente.";
      message(e.message, "bad");
    }
  }
  async function save(automatic = false) {
    if (!data?.admin || saving) return;
    if (
      automatic &&
      !confirm(
        "Restaurar a seleção definida no ambiente? A lista manual será substituída.",
      )
    )
      return;
    if (
      !automatic &&
      !draft.size &&
      !confirm(
        "Pausar o monitoramento de todos os projetos? O histórico será preservado.",
      )
    )
      return;
    saving = true;
    $("#picker").inert = true;
    controls();
    message("Salvando a seleção…");
    $("#message").scrollIntoView({ block: "nearest" });
    let saved = false;
    try {
      await api("repositories", {
        scope: data.scope,
        revision: data.revision,
        ids: automatic ? null : [...draft],
      });
      saved = true;
      message("Seleção salva. Atualizando as avaliações…", "good");
      let busy = true;
      for (let attempt = 0; attempt < 60 && busy; attempt++) {
        await new Promise((resolve) =>
          setTimeout(resolve, attempt < 3 ? 600 : 2000),
        );
        busy = (await api("status")).busy;
      }
      const ok = await onSaved();
      saving = false;
      await open(true, [], true);
      if (data)
        message(
          busy
            ? "Seleção salva. A coleta continua em andamento."
            : ok
              ? "Seleção salva e painel atualizado."
              : "Seleção salva. Verifique a saúde do coletor para conferir a última avaliação.",
          ok || busy ? "good" : "warn",
        );
    } catch (e) {
      message((saved ? "Seleção salva. " : "") + e.message, "bad");
    } finally {
      saving = false;
      $("#picker").inert = false;
      if (data) controls();
    }
  }
  $("#repoQuery").oninput = () => {
    if (data) draw();
  };
  $("#repoList").onchange = (e) => {
    if (!data?.admin || saving) return;
    const { checked, value } = e.target;
    if (checked) draft.add(value);
    else draft.delete(value);
    e.target.closest("label").querySelector(".repoState").textContent =
      state(value);
    if (onlyChosen) draw();
    else controls();
  };
  $("#chooseVisible").onclick = () => {
    const rows = visible();
    const remove = rows.every((r) => draft.has(r.id));
    for (const r of rows)
      if (remove) draft.delete(r.id);
      else draft.add(r.id);
    draw();
  };
  $("#allRepos").onclick = () => {
    onlyChosen = false;
    draw();
  };
  $("#onlyChosen").onclick = () => {
    onlyChosen = true;
    draw();
  };
  $("#cancelSelection").onclick = reset;
  $("#saveSelection").onclick = () => save();
  $("#automatic").onclick = () => save(true);
  return { open };
}
