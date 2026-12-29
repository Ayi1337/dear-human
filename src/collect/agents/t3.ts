import { join } from "node:path";
import { find, hash, stamp, text, uint, type Stats } from "../io.js";
import { object, readJson, type Paths, type Agent } from "./base.js";

export function recover(paths: Paths, stats: Stats, get: (id: "claude" | "codex") => Agent) {
  const root = join(paths.root("T3_HOME", ".t3"), "userdata");
  const files = find(root, 0, /^usage-scan-cache-v\d+\.json$/, stats).sort((a, b) =>
    b.localeCompare(a, "en", { numeric: true }),
  );
  for (const file of files) {
    const data = readJson(file, stats, 256);
    if (!object(data) || !Array.isArray(data.models) || !object(data.files)) {
      stats.issue("unsupportedSchema");
      continue;
    }
    for (const [path, f] of Object.entries(data.files)) {
      if (!object(f) || !Array.isArray(f.r) || !["codex", "claude"].includes(f.p)) continue;
      const a = get(f.p);
      const parts = path.split(/[\\/]/),
        name = parts.at(-1)!.replace(/\.(?:gz|zstd?)$/, "");
      if (a.files.has(name)) {
        stats.issue("alreadyScannedFiles");
        continue;
      }
      const stem = name.replace(/\.jsonl$/, "");
      const id = parts.at(-2) === "subagents" ? (parts.at(-3) ?? stem) : (stem.match(/[0-9a-f-]{36}$/i)?.[0] ?? stem);
      const session = f.p === "codex" ? hash(id) : id;
      for (const r of f.r) {
        if (!Array.isArray(r) || r.length < 7) continue;
        const time = stamp(r[0]);
        if (!a.period.has(time)) continue;
        const model = uint(r[1]) === r[1] ? text(data.models[r[1]]) : "";
        const key = text(r[8]);
        const claim = hash(
          key ? (f.p === "claude" ? key.split(":")[0] : key) : JSON.stringify([name, ...r.slice(0, 7)]),
        );
        if (a.claims.has(claim)) {
          stats.issue("duplicates");
          continue;
        }
        const usage = { fresh: uint(r[3]), read: uint(r[4]), write: uint(r[5]), output: uint(r[6]) };
        if (!Object.values(usage).some(Boolean)) continue;
        if (a.record({ session, time, usage, model })) {
          a.claims.add(claim);
          a.recovered++;
          stats.add(a.period.day(time));
        }
      }
    }
    break;
  }
}
