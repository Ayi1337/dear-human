import { join, resolve } from "node:path";
import { readDB, select, stamp, text, uint, type Row } from "../io.js";
import { Agent, parse, Paths, usage } from "./base.js";

export function databases(a: Agent, paths: Paths) {
  if (a.source === "zcode") {
    const roots = paths.env.ZCODE_HOME?.split(",")
      .map((x) => x.trim())
      .filter(Boolean) ?? [join(paths.home, ".zcode")];
    for (const root of new Set(roots))
      readDB(join(resolve(root.replace(/^~\//, paths.home + "/")), "cli/db/db.sqlite"), a.stats, (db) => {
        const q = select(db, "model_usage", [
          "id",
          "session_id",
          "started_at",
          "completed_at",
          "model_id",
          "status",
          "input_tokens",
          "output_tokens",
          "reasoning_tokens",
          "cache_read_input_tokens",
          "cache_creation_input_tokens",
          "computed_total_tokens",
          "cost_usd",
        ]);
        if (!q) return a.stats.issue("unsupportedSchema");
        for (const row of q.iterate()) {
          if (!row.session_id || (row.status && row.status !== "completed")) continue;
          const u = usage(a, row, { inclusive: true, reasoningExtra: true });
          if (u)
            a.record({
              time: stamp(row.started_at ?? row.completed_at),
              session: String(row.session_id),
              id: row.id == null ? undefined : String(row.id),
              model: row.model_id,
              usage: u,
              calls: 1,
            });
        }
      });
    return;
  }
  const goose = a.source === "goose";
  const files = goose
    ? [paths.data, join(paths.data, "Block"), ...paths.appDirs].map((x) => join(x, "goose/sessions/sessions.db"))
    : [join(paths.root("HERMES_HOME", ".hermes"), "state.db")];
  for (const path of new Set(files))
    readDB(path, a.stats, (db) => {
      const q = select(db, "sessions", [
        "id",
        "model",
        "model_config_json",
        "created_at",
        "started_at",
        "updated_at",
        "ended_at",
        "input_tokens",
        "output_tokens",
        "total_tokens",
        "accumulated_input_tokens",
        "accumulated_output_tokens",
        "accumulated_total_tokens",
        "cache_read_tokens",
        "cache_write_tokens",
        "reasoning_tokens",
        "estimated_cost_usd",
        "actual_cost_usd",
      ]);
      if (!q) return a.stats.issue("unsupportedSchema");
      for (const row of q.iterate()) {
        const r: Row = row;
        const cumulative =
          goose && [r.accumulated_input_tokens, r.accumulated_output_tokens, r.accumulated_total_tokens].some(uint);
        const u = usage(
          a,
          cumulative
            ? {
                input: r.accumulated_input_tokens ?? r.input_tokens,
                output: r.accumulated_output_tokens ?? r.output_tokens,
                total: r.accumulated_total_tokens,
              }
            : r,
          { reasoningExtra: !goose, cost: r.actual_cost_usd ?? r.estimated_cost_usd },
        );
        if (!u || r.id == null) continue;
        const at = r.created_at ?? r.started_at;
        const time = stamp(
          typeof at === "string" && /^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d$/.test(at) ? at.replace(" ", "T") + "Z" : at,
        );
        a.record({
          time,
          session: String(r.id),
          id: "summary",
          model: text(r.model) || parse(r.model_config_json)?.model_name,
          usage: u,
          approximate: true,
        });
      }
    });
}
