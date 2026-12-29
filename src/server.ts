import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { DatabaseSync } from "node:sqlite";
import { readFileSync } from "node:fs";
import { z } from "zod";
import { join } from "node:path";
import { appName, pkg } from "./config.js";
import { readJson } from "./files.js";
import { inspectPublished, compose, display } from "./content/compose.js";
import { renderHtml, socialImage } from "./render.js";
import { factsSchema } from "./types.js";

const archive = appName + ".tgz";
const inputSchema = z.strictObject({
  report: z.unknown().transform(inspectPublished),
  days: z.int().min(1).max(365).default(30),
});
const digest = (s: string) => createHash("sha256").update(s).digest();
const key = () => randomBytes(24).toString("base64url");
const error = (res: ServerResponse, status: number, message: string) => {
  res.writeHead(status, { "content-type": "application/json; charset=utf-8" });
  res.end(JSON.stringify({ error: message }));
};
export function origin(raw: string) {
  const u = new URL(raw);
  if (
    u.username ||
    u.password ||
    u.pathname !== "/" ||
    u.search ||
    u.hash ||
    !(u.protocol === "https:" || (u.protocol === "http:" && ["127.0.0.1", "localhost", "[::1]"].includes(u.hostname)))
  )
    throw new Error("请使用不含路径的 HTTPS 域名或本机 HTTP 地址。");
  return u.origin;
}
type Settings = {
  file: string;
  origin?: string;
  token?: string;
  packageFile?: string;
  now?: () => number;
  limit?: number;
};

export function sharingServer(opts: Settings) {
  const configured = opts.origin ? origin(opts.origin) : undefined;
  const bundle = opts.packageFile ? readFileSync(opts.packageFile) : undefined;
  if (bundle && (!opts.packageFile!.endsWith(".tgz") || bundle[0] !== 31 || bundle[1] !== 139))
    throw new Error("DEAR_HUMAN_PUBLIC_PACKAGE 应指向可公开下载的 npm pack 安装包。");
  const now = opts.now ?? Date.now;
  const db = new DatabaseSync(opts.file);
  db.exec(`PRAGMA journal_mode=WAL; PRAGMA secure_delete=ON; PRAGMA busy_timeout=3000;
    CREATE TABLE IF NOT EXISTS reports(id TEXT PRIMARY KEY, body TEXT NOT NULL, secret BLOB NOT NULL, expires INTEGER NOT NULL);
    CREATE INDEX IF NOT EXISTS expiry ON reports(expires);`);
  const purge = () => db.prepare("DELETE FROM reports WHERE expires<=?").run(now());
  purge();
  const buckets = new Map<string, number>();
  const sweep = setInterval(() => {
    buckets.clear();
    purge();
  }, 3600000).unref();
  const lookup = db.prepare("SELECT body,expires,secret FROM reports WHERE id=? AND expires>?");
  const previews = new Map<string, Buffer>();
  const demo = display(
    compose(
      factsSchema.parse(readJson(join(pkg, "examples/sample.json"))),
      readJson(join(pkg, "examples/letter.json")),
    ),
  );
  async function handle(req: IncomingMessage, res: ServerResponse) {
    const addr = server.address();
    const home = configured ?? "http://127.0.0.1:" + (typeof addr === "object" && addr?.port);
    const path = req.url?.split("?")[0] ?? "";
    res.setHeader("x-content-type-options", "nosniff");
    res.setHeader("cache-control", "no-store");
    res.setHeader("x-frame-options", "DENY");
    res.setHeader("referrer-policy", "no-referrer");
    res.setHeader("x-robots-tag", "noindex,nofollow,noarchive");
    if (req.method === "GET" && path === "/healthz") {
      res.end("ok");
      return;
    }
    if (bundle && (req.method === "GET" || req.method === "HEAD") && path === "/" + archive) {
      res.writeHead(200, {
        "content-type": "application/gzip",
        "content-length": bundle.byteLength,
        "content-disposition": `attachment; filename="${archive}"`,
      });
      res.end(bundle);
      return;
    }
    if ((req.method === "GET" || req.method === "HEAD") && (path === "/" || path === "/og.png")) {
      if (path === "/og.png") {
        const preview = previews.get("demo") ?? (await socialImage(demo));
        previews.set("demo", preview);
        res.writeHead(200, { "content-type": "image/png" });
        res.end(preview);
      } else {
        res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
        res.end(renderHtml(demo, { publicURL: home, demo: true, download: !!bundle }));
      }
      return;
    }
    if (req.method === "POST" && path === "/api/reports") {
      if (opts.token && !timingSafeEqual(digest(req.headers.authorization ?? ""), digest("Bearer " + opts.token)))
        return error(res, 401, "需要发布凭据。");
      if (req.headers.origin && req.headers.origin !== home) return error(res, 403, "来源不匹配。");
      if (req.headers["content-type"]?.split(";")[0] !== "application/json") return error(res, 415, "只接受 JSON。");
      const client = req.socket.remoteAddress ?? "";
      const n = (buckets.get(client) ?? 0) + 1;
      if (n > (opts.limit ?? 60) || buckets.size > 10000) return error(res, 429, "请稍后重试。");
      buckets.set(client, n);
      const chunks: Buffer[] = [];
      let size = 0;
      for await (const chunk of req) {
        size += chunk.length;
        if (size > 65536) return error(res, 413, "请求过大。");
        chunks.push(chunk);
      }
      let input;
      try {
        input = inputSchema.parse(JSON.parse(Buffer.concat(chunks).toString()));
      } catch {
        return error(res, 400, "不是可分享的报告，请先执行本地校验。");
      }
      const id = randomBytes(12).toString("base64url"),
        deleteToken = key();
      const expires = now() + input.days * 86400000;
      db.prepare("INSERT INTO reports VALUES(?,?,?,?)").run(
        id,
        JSON.stringify(input.report),
        digest(deleteToken),
        expires,
      );
      res.writeHead(201, { "content-type": "application/json; charset=utf-8" });
      res.end(JSON.stringify({ id, url: home + "/s/" + id, deleteToken, expiresAt: new Date(expires).toISOString() }));
      return;
    }
    const page = path.match(/^\/s\/([\w-]{16})(\/og\.png)?$/),
      del = path.match(/^\/api\/reports\/([\w-]{16})$/);
    if (req.method === "DELETE" && del) {
      const row = lookup.get(del[1], now());
      if (!row) return error(res, 404, "报告不存在或已过期。");
      const secret = String(req.headers["x-delete-token"] ?? "");
      if (!secret || !timingSafeEqual(digest(secret), row.secret as Uint8Array))
        return error(res, 403, "删除凭据不正确。");
      db.prepare("DELETE FROM reports WHERE id=?").run(del[1]);
      previews.delete(del[1]);
      res.writeHead(204);
      res.end();
      return;
    }
    if ((req.method === "GET" || req.method === "HEAD") && page) {
      const id = page[1],
        row = lookup.get(id, now());
      if (!row) return error(res, 404, "报告不存在或已过期。");
      const data = inspectPublished(JSON.parse(String(row.body)));
      if (page[2]) {
        let blob = previews.get(id);
        if (!blob) {
          blob = await socialImage(data);
          if (previews.size >= 16) previews.delete(previews.keys().next().value!);
          previews.set(id, blob);
        }
        res.writeHead(200, { "content-type": "image/png" });
        res.end(blob);
      } else {
        res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
        res.end(renderHtml(data, { publicURL: home + "/s/" + id, download: !!bundle }));
      }
      return;
    }
    error(res, 404, "没有这份年报。");
  }
  const server = createServer({ requestTimeout: 15000, headersTimeout: 12000 }, (req, res) => {
    handle(req, res).catch(() => {
      if (!res.headersSent) error(res, 500, "服务暂不可用。");
      else res.end();
    });
  });
  server.once("close", () => {
    clearInterval(sweep);
    db.close();
  });
  return server;
}
