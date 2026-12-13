import { lookup } from "node:dns/promises";
import { get as https } from "node:https";
import { get as http } from "node:http";
import ip from "ipaddr.js";

export function publicUrl(raw: string) {
  try {
    const url = new URL(raw);
    if (
      !["http:", "https:"].includes(url.protocol) ||
      url.username ||
      url.password ||
      url.search ||
      url.hash
    )
      return;
    return url.href.replace(/\/$/, "");
  } catch {
    return;
  }
}
export async function health(raw: string) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5000);
  try {
    const url = new URL(raw + "/health");
    const host = url.hostname.replace(/^\[|\]$/g, "");
    const address = await Promise.race([
      lookup(host),
      new Promise<never>((_, reject) =>
        controller.signal.addEventListener("abort", () => reject(Error())),
      ),
    ]);
    if (ip.process(address.address).range() !== "unicast") return undefined;
    // Usa o mesmo endereço validado na conexão e não segue redirecionamentos.
    return await new Promise<boolean>((resolve) => {
      const get = url.protocol === "https:" ? https : http;
      get(
        url,
        {
          agent: false,
          family: address.family,
          signal: controller.signal,
          lookup: (_host, _opts, cb) =>
            cb(null, address.address, address.family),
        },
        (res) => {
          resolve(
            !!res.statusCode && res.statusCode >= 200 && res.statusCode < 300,
          );
          res.destroy();
        },
      ).on("error", () => resolve(false));
    });
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}
