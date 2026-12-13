export type Status = "CUMPRE" | "PARCIAL" | "NAO_CUMPRE" | "SEM_DADOS";
export const check = (status: Status, reason: string) => ({ status, reason });
export const unknownCheck = () =>
  check(
    "SEM_DADOS",
    "Não foi possível ler os dados. Confira as permissões do GitHub e tente novamente.",
  );
export type Check = ReturnType<typeof check>;
export function level(checks: Check[]) {
  const i = checks.findIndex((c) => c.status !== "CUMPRE");
  return i < 0 ? checks.length : i;
}
export type Repo = {
  id: number;
  full_name: string;
  default_branch: string;
  html_url: string;
};
export type Result = {
  repo: Repo;
  checks: [Check, Check, Check];
  up?: boolean;
  url?: string;
};
export const day = 86400000;
