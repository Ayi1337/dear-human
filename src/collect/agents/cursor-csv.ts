import { createReadStream } from "node:fs";
import { createInterface } from "node:readline";
import { stamp } from "../io.js";
import { Agent, usage } from "./base.js";

function fields(s: string) {
  const row: string[] = [];
  let v = "",
    quote = false;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (c === '"') {
      if (quote && s[i + 1] === '"') {
        v += c;
        i++;
      } else quote = !quote;
    } else if (c === "," && !quote) {
      row.push(v.trim());
      v = "";
    } else v += c;
  }
  if (quote) return [];
  row.push(v.trim());
  return row;
}
export async function cursorCsv(a: Agent, files: string[]) {
  const days = new Set<string>();
  for (const file of new Set(files)) {
    a.stats.files++;
    const occurrences = new Map<string, number>();
    let headers: string[] = [];
    const stream = createReadStream(file);
    try {
      const lines = createInterface({ input: stream, crlfDelay: Infinity });
      for await (const line of lines) {
        if (!line.trim()) continue;
        const row = fields(line.replace(/^\ufeff/, ""));
        if (!headers.length) {
          headers = row.map((s) => s.toLowerCase());
          if (headers.includes("user") || headers.includes("email")) {
            a.stats.issue("teamExport");
            break;
          }
          if (!["date", "model", "total tokens"].every((k) => headers.includes(k))) {
            a.stats.issue("unsupportedSchema");
            break;
          }
          continue;
        }
        if (row.length !== headers.length) {
          a.stats.issue("invalidLines");
          continue;
        }
        const get = (k: string) => row[headers.indexOf(k)] ?? "";
        const num = (k: string) => Number(get(k).replaceAll(",", ""));
        const total = num("total tokens"),
          time = stamp(get("date"));
        if (!time || !Number.isSafeInteger(total) || total < 0) {
          a.stats.issue("invalidLines");
          continue;
        }
        if (!total || !a.period.has(time)) continue;
        const input = num("input (w/o cache write)"),
          read = num("cache read"),
          output = num("output tokens");
        const written = num("input (w/ cache write)");
        const write = written + read + output === total && written >= input ? written - input : written;
        const cost = get("cost").replace(/^\$/, "");
        const u = usage(a, { input, cacheRead: read, cacheWrite: write, output, total }, { cost, inclusive: false });
        if (!u) continue;
        const model = get("model");
        const key = JSON.stringify([time, model, total, read, write, output, cost]);
        const index = occurrences.get(key) ?? 0;
        occurrences.set(key, index + 1);
        if (a.record({ session: "", id: key + ":" + index, time, usage: u, model })) days.add(a.period.day(time));
      }
    } catch {
      a.stats.issue("unreadableFiles");
    } finally {
      stream.destroy();
    }
  }
  return days;
}
