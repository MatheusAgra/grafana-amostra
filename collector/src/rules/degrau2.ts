import { check, unknownCheck } from "./model.js";
export type Stage = "success" | "stale" | "missing";
export function d2(gated: boolean | null, stage?: Stage, days = 30) {
  if (gated === null)
    return check("NAO_CUMPRE", "Nenhum deploy automático depois do merge");
  if (!stage) return unknownCheck();
  const missing = [];
  if (!gated) missing.push("sem esperar os testes");
  if (stage === "stale")
    missing.push("último sucesso em stage tem mais de " + days + " dias");
  if (stage === "missing") missing.push("sem registro de sucesso em stage");
  return missing.length
    ? check("PARCIAL", "Faz deploy no merge, mas " + missing.join(" e "))
    : check("CUMPRE", "Deploy após testes com sucesso recente em stage");
}
