import { d1 } from "../rules/degrau1.js";
import { d2 } from "../rules/degrau2.js";
import { d3 } from "../rules/degrau3.js";
import { unknownCheck, type Result } from "../rules/model.js";
const names = [
  "agenda",
  "recibos",
  "portal",
  "eventos",
  "catalogo",
  "reservas",
  "biblioteca",
  "oficinas",
];
export function seed(daysAgo = 0): Result[] {
  return names.map((n, i) => {
    const full_name = "demo/projeto-" + n;
    const repo = {
      id: -i - 1,
      full_name,
      default_branch: "main",
      html_url: "https://github.com/" + full_name,
    };
    if (i === 0)
      return { repo, checks: [unknownCheck(), unknownCheck(), unknownCheck()] };
    const age = 59 - daysAgo;
    const ci = i > 1 && age >= 48 - i * 7;
    const stage = age >= 89 - i * 10;
    const prod = age >= 122 - i * 11;
    const guide = prod ? "health e rollback" : i === 5 ? "publicar" : "";
    return {
      repo,
      checks: [
        d1(ci || i > 1, ci, ci),
        d2(
          stage ? true : i === 3 ? false : i === 2 ? true : null,
          stage ? "success" : i === 2 ? "stale" : "missing",
        ),
        d3([], [guide.padEnd(guide ? 310 : 0)], []),
      ],
      up: stage ? i !== 5 : undefined,
    };
  });
}
