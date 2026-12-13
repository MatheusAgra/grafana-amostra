import { check, unknownCheck } from "./model.js";
export function d1(
  pr: boolean,
  protection?: boolean,
  green?: boolean,
  branch = "main",
) {
  if (!pr) return check("NAO_CUMPRE", "Nenhum workflow roda em pull request");
  if (green === undefined) return unknownCheck();
  const missing = [];
  if (protection === undefined)
    missing.push("não foi possível confirmar a proteção da " + branch);
  else if (!protection)
    missing.push("a " + branch + " permite merge sem exigir CI verde");
  if (!green) missing.push("nenhuma execução recente passou");
  return missing.length
    ? check("PARCIAL", "Tem CI, mas " + missing.join(" e "))
    : check("CUMPRE", "CI passou recentemente e a branch exige checks");
}
