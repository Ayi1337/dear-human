import { hash, text, uint, type Row } from "./io.js";

export const dictionary = {
  brief: "简单",
  peek: "看一下",
  look: "看看",
  this: "一下",
  improve: "优化",
  discuss: "讨论",
  why: "为什么",
  continue: "继续",
  feasible: "能不能",
  wonder: "你觉得",
  thanks: "谢谢",
  only: "只是",
  all: "全部",
  direct: "直接",
  redo: "重新",
  please: "请",
} as const;
type Word = keyof typeof dictionary;
type Input = {
  time?: number;
  size: number;
  images: number;
  short: boolean;
  words: Word[];
  key?: string;
  marks: number;
  double: boolean;
  justContinue: boolean;
};
function message(x: Row, phrases: boolean): Input {
  const content = Array.isArray(x.content) ? x.content : [];
  const s = (content.length ? content.map((b: Row) => text(b?.text)).join("") : text(x.message) || text(x.text)).trim();
  const images =
    content.filter((b: Row) => /^(?:image|localImage|local_image|input_image)$/.test(b?.type)).length +
    (Array.isArray(x.images) ? x.images.length : 0);
  const size = [...s].length;
  const short = !!size && size <= 240 && !/[:][/][/]|[<>/\\@{}`]|AGENTS[.]md|\w{24}/i.test(s);
  const normalized =
    phrases && short
      ? s
          .normalize("NFKC")
          .toLowerCase()
          .replace(/[\s，。！？、,.!?~～…]+/gu, "")
      : "";
  const words = phrases && short ? (Object.keys(dictionary) as Word[]).filter((k) => s.includes(dictionary[k])) : [];
  return {
    time: uint(x.time) || undefined,
    size,
    images,
    short,
    words,
    key: normalized ? hash(normalized) : undefined,
    marks: phrases && short ? (s.match(/[?？]/g)?.length ?? 0) : 0,
    double: phrases && short && /[?？].*[?？]/.test(s),
    justContinue: normalized === "继续",
  };
}

type Step =
  | { k: "u"; data: Input }
  | { k: "c"; key?: string; result?: "x" | "o" }
  | { k: "f"; files: [string, string, string, string][] }
  | { k: "i" | "m"; key?: string; server?: string }
  | { k: "w" | "s" | "a" | "p" | "g" };

function step(x: Row, phrases: boolean): Step | undefined {
  const type = text(x.type).toLowerCase().replaceAll("_", "");
  switch (type) {
    case "usermessage":
      return { k: "u", data: message(x, phrases) };
    case "commandexecution": {
      const code = x.exitCode ?? x.exit_code;
      return {
        k: "c",
        key: x.cwd && x.command ? hash(x.cwd + "\0" + x.command) : undefined,
        result:
          typeof code !== "number"
            ? undefined
            : code === 0 && x.status === "completed"
              ? "o"
              : code !== 0 && x.status === "failed"
                ? "x"
                : undefined,
      };
    }
    case "filechange": {
      if (x.status !== "completed") return;
      const files: [string, string, string, string][] = [];
      const add = (path: string, kind: string) => {
        if (!path) return;
        const suffix = path.match(/[.]([^.\/\\]{1,8})$/)?.[1]?.toLowerCase() || "";
        files.push([
          hash(path),
          ["add", "delete", "update"].includes(kind) ? kind : "other",
          hash(path.replace(/[^/\\]+$/, "")),
          ["md", "py"].includes(suffix) ? suffix : suffix ? hash(suffix) : "",
        ]);
      };
      if (Array.isArray(x.changes)) for (const c of x.changes) add(text(c?.path), text(c?.kind?.type ?? c?.kind));
      else
        for (const [path, c] of Object.entries(x.changes ?? {}) as [string, Row][]) add(path, text(c?.type ?? c?.kind));
      return { k: "f", files };
    }
    case "imageview":
      return { k: "i", key: x.path ? hash(String(x.path)) : undefined };
    case "mcptoolcall":
      return {
        k: "m",
        key: x.server && x.tool ? hash(x.server + "\0" + x.tool) : undefined,
        server: x.server ? hash(String(x.server)) : undefined,
      };
    case "websearch":
      return { k: "w" };
    case "imagegeneration":
      if (x.status === "completed") return { k: "g" };
      break;
    case "extension":
      if (/image(?:_gen)?[._]?generation/i.test(text(x.kind)) && x.status === "completed") return { k: "g" };
      if (/web.?search/i.test(text(x.kind))) return { k: "w" };
      break;
    case "contextcompaction":
      return { k: "p" };
    case "sleep":
      return { k: "s" };
    case "subagentactivity":
      return { k: "a" };
  }
  return;
}

export type Life = {
  thread: string;
  turn: string;
  start: number;
  end: number;
  duration?: number;
  status: string;
  root?: string;
};
export type Turn = Life & ReturnType<Steps["summary"]> & { dir?: string; episode?: string; usage?: Usage };
export type Usage = {
  responses: number;
  tokens: number;
  input: number;
  cache: number;
  output: number;
  reason: number;
  hasReason: boolean;
};
export const counter = <K>(c: Map<K, number>, k: K) => {
  const n = (c.get(k) ?? 0) + 1;
  c.set(k, n);
  return n;
};
export const high = (numbers: Iterable<number>) => {
  let max = 0;
  for (const v of numbers) max = Math.max(v, max);
  return max;
};
export class Steps {
  rows: { at: number; step: Step }[] = [];
  constructor(private phrases: boolean) {}
  add(at: number, x: Row) {
    const s = step(x, this.phrases);
    if (s) this.rows.push({ at, step: s });
  }
  summary() {
    const input: Input[] = [],
      cmds = new Map<string, number>(),
      fails = new Map<string, number>(),
      waiting = new Map<string, number>();
    const views = new Map<string, number>(),
      mcp = new Map<string, number>(),
      servers = new Set<string>(),
      paths = new Map<string, number>();
    const added = new Set<string>(),
      deleted = new Set<string>(),
      temporary = new Set<string>(),
      dirs = new Set<string>(),
      suffixes = new Set<string>();
    const actions: string[] = [];
    let md = 0,
      py = 0,
      addEdit = false,
      recover = 0,
      edits = 0,
      red = 0,
      repeatedFail = 0,
      streak = 0,
      redStreak = 0,
      first = "",
      last = "";
    for (const { step: s } of this.rows.sort((a, b) => a.at - b.at)) {
      actions.push(s.k);
      switch (s.k) {
        case "u":
          input.push(s.data);
          break;
        case "f":
          edits++;
          for (const [path, kind, dir, ext] of s.files) {
            const firstPath = counter(paths, path) === 1;
            dirs.add(dir);
            if (ext) suffixes.add(ext);
            if (firstPath && ext === "md") md++;
            if (firstPath && ext === "py") py++;
            if (kind === "add") added.add(path);
            if (kind === "update" && added.has(path)) addEdit = true;
            if (kind === "delete") {
              deleted.add(path);
              if (added.has(path)) temporary.add(path);
            }
          }
          break;
        case "i":
          if (s.key) counter(views, s.key);
          break;
        case "m":
          if (s.key) counter(mcp, s.key);
          if (s.server) servers.add(s.server);
          break;
        case "c":
          if (!s.key) break;
          counter(cmds, s.key);
          if (!s.result) break;
          first ||= s.result;
          last = s.result;
          if (s.result === "x") {
            red++;
            redStreak = Math.max(redStreak, ++streak);
            repeatedFail = Math.max(repeatedFail, counter(fails, s.key));
            waiting.set(s.key, edits);
          } else {
            if ((waiting.get(s.key) ?? edits) < edits) recover++;
            waiting.delete(s.key);
            fails.delete(s.key);
            streak = 0;
          }
      }
    }
    const seq = actions.join("");
    const count = (k: string) => seq.split(k).length - 1;
    const rounds = seq.replace(/[^fi]/g, "").replace(/f+/g, "f").replace(/i+/g, "i").split("fi").length - 1;
    return {
      seq,
      input,
      chars: input[0]?.size ?? 0,
      plain: input.length === 1 && input[0].short && !input[0].images,
      images: count("g"),
      attachments: input.reduce((n, u) => n + u.images, 0),
      mcp: count("m"),
      commands: count("c"),
      web: count("w"),
      views: count("i"),
      edits,
      rounds,
      files: paths.size,
      compactions: count("p"),
      tools: seq.replace(/[^cfmiwg]/g, "").length,
      serverCount: servers.size,
      repeatMcp: high(mcp.values()),
      repeatView: high(views.values()),
      repeatCmd: high(cmds.values()),
      repeatPath: high(paths.values()),
      temporary: temporary.size,
      created: added.size,
      deleted: deleted.size,
      addEdit,
      dirs: dirs.size,
      types: suffixes.size,
      md,
      py,
      docsOnly: !!paths.size && md === paths.size,
      fivePaths: [...paths.values()].filter((n) => n >= 5).length,
      recover,
      red,
      repeatedFail,
      redStreak,
      redGreen: first === "x" && last === "o",
    };
  }
}
export function usage(x: Row | undefined): Usage | undefined {
  if (!x || typeof x.input_tokens !== "number" || typeof x.output_tokens !== "number") return;
  const input = uint(x.input_tokens),
    output = uint(x.output_tokens),
    cache = uint(x.cached_input_tokens),
    reason = uint(x.reasoning_output_tokens);
  if (
    input + output === 0 ||
    cache > input ||
    reason > output ||
    (x.total_tokens != null && x.total_tokens !== input + output)
  )
    return;
  return {
    responses: 1,
    tokens: input + output,
    input,
    output,
    cache,
    reason,
    hasReason: typeof x.reasoning_output_tokens === "number",
  };
}
export function plus(a: Usage | undefined, b: Usage): Usage {
  if (!a) return { ...b };
  for (const k of ["responses", "tokens", "input", "output", "cache", "reason"] as const) a[k] += b[k];
  a.hasReason &&= b.hasReason;
  return a;
}
