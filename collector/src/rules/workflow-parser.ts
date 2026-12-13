import { parse } from "yaml";
import picomatch from "picomatch";
type Step = { name?: string; run?: string; uses?: string };
type Job = {
  name?: string;
  needs?: string | string[];
  steps?: Step[];
  environment?: string | { name: string };
  uses?: string;
};
type Filter = {
  branches?: string | string[];
  "branches-ignore"?: string | string[];
  tags?: unknown;
  "tags-ignore"?: unknown;
};
export type Workflow = {
  globalEnv: unknown;
  file: string;
  text: string;
  on: string | string[] | Record<string, Filter | null>;
  jobs: Record<string, Job>;
};
export const list = (s?: string | string[]) =>
  s == null ? [] : Array.isArray(s) ? s : [s];
export function workflow(file: string, text: string): Workflow {
  const obj = parse(text, { maxAliasCount: 30 });
  return {
    globalEnv: obj?.env ?? {},
    file,
    text,
    on: obj?.on ?? {},
    jobs: obj?.jobs ?? {},
  };
}
export function triggers(w: Workflow, event: string, branch: string) {
  if (typeof w.on === "string" || Array.isArray(w.on))
    return list(w.on).includes(event);
  if (!Object.hasOwn(w.on, event)) return false;
  const f = w.on[event];
  if (!f) return true;
  const matches = (p: string) =>
    picomatch(p, { dot: true, nonegate: true })(branch);
  if (list(f["branches-ignore"]).some(matches)) return false;
  if (!f.branches)
    return !!f["branches-ignore"] || !(f.tags || f["tags-ignore"]);
  let included = false;
  for (const p of list(f.branches)) {
    const negative = p.startsWith("!");
    if (matches(negative ? p.slice(1) : p)) included = !negative;
  }
  return included;
}
export function deploy(w: Workflow) {
  const jobs = Object.entries(w.jobs);
  const test = /\b(test(s|ar)?|build|vitest|jest|pytest|check)\b/i;
  const marker = /coolify|railway/i;
  const tests = (step: Step) =>
    test.test([step.name, step.run, step.uses].join(" "));
  let found = false;
  for (const [id, j] of jobs) {
    const steps = j.steps ?? [];
    const pos = steps.findIndex(
      (s) => /deploy/i.test(s.name ?? "") || marker.test(JSON.stringify(s)),
    );
    if (
      pos < 0 &&
      !/deploy/i.test(id + " " + j.name) &&
      !marker.test(JSON.stringify(j)) &&
      !marker.test(JSON.stringify(w.globalEnv))
    )
      continue;
    found = true;
    if (
      list(j.needs).some((key) => {
        const dep = w.jobs[key];
        return (
          dep &&
          (/^(ci|quality)$/i.test(key) ||
            test.test(key + " " + dep.name) ||
            dep.steps?.some(tests))
        );
      }) ||
      steps.slice(0, pos < 0 ? -1 : pos).some(tests)
    )
      return true;
  }
  return found ? false : null;
}
