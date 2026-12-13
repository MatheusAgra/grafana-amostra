import { z } from "zod";
const csv = (fallback: string) =>
  z
    .string()
    .default(fallback)
    .transform((v) =>
      v
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean),
    );
const required = z.string().trim().min(1);
export const schema = z
  .object({
    MODE: z.enum(["demo", "github"]),
    DATABASE_URL: required.url(),
    GRAFANA_READER_PASSWORD: z.string().trim().default(""),
    DB_MANAGED_EXTERNALLY: z.enum(["true", "false"]).default("false"),
    GITHUB_TOKEN: z.string().trim().default(""),
    GITHUB_ORG: z.string().trim().default(""),
    REPO_TOPIC: z.string().trim().default(""),
    REPO_ALLOWLIST: csv(""),
    STAGE_ENV_NAMES: csv("stage,staging,homologacao"),
    PROD_ENV_NAMES: csv("production,producao"),
    STALE_DAYS: z.coerce.number().int().positive().default(30),
    INTERVAL_MINUTES: z.coerce.number().int().min(1).max(35000).default(15),
    HEALTHCHECK_ENABLED: z
      .enum(["true", "false"])
      .default("true")
      .transform((v) => v === "true"),
  })
  .superRefine((c, ctx) => {
    if (c.DB_MANAGED_EXTERNALLY === "false" && !c.GRAFANA_READER_PASSWORD)
      ctx.addIssue({
        code: "custom",
        path: ["GRAFANA_READER_PASSWORD"],
        message: "obrigatório para migrações locais",
      });
    if (c.MODE === "demo") return;
    for (const key of ["GITHUB_TOKEN", "GITHUB_ORG"] as const)
      if (!c[key])
        ctx.addIssue({ code: "custom", path: [key], message: "obrigatório" });
    if (
      !c.REPO_TOPIC &&
      c.REPO_ALLOWLIST.some(
        (n) =>
          !/^[-\w.]+\/[-\w.]+$/.test(n) ||
          n.split("/")[0].toLowerCase() !== c.GITHUB_ORG.toLowerCase(),
      )
    )
      ctx.addIssue({
        code: "custom",
        path: ["REPO_ALLOWLIST"],
        message: "informe org/repo ou REPO_TOPIC",
      });
  });
export type Config = z.infer<typeof schema>;
