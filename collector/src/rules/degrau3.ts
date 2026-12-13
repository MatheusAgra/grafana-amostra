import { check } from "./model.js";
import { triggers, type Workflow } from "./workflow-parser.js";
export function d3(workflows: Workflow[], guides: string[], names: string[]) {
  const manual = workflows.filter(
    (w) =>
      triggers(w, "workflow_dispatch", "") &&
      Object.values(w.jobs).some((j) =>
        names.includes(
          typeof j.environment === "string"
            ? j.environment
            : (j.environment?.name ?? ""),
        ),
      ),
  );
  const docs = guides.filter((g) => [...g].length >= 300);
  if (!manual.length && !docs.length)
    return check(
      "NAO_CUMPRE",
      "Deploy de produção não está documentado nem automatizado",
    );
  return [...docs, ...manual.map((w) => w.text)].some(
    (s) => /health/i.test(s) && /rollback|reverter|versão anterior/i.test(s),
  )
    ? check("CUMPRE", "Deploy com verificação de saúde e instruções de volta")
    : check(
        "PARCIAL",
        "Tem caminho de deploy, mas não explica como conferir e como voltar",
      );
}
