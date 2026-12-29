import assert from "node:assert/strict";
import { readFileSync, statSync, writeFileSync } from "node:fs";
import { gzipSync } from "node:zlib";
import { once } from "node:events";
import { join } from "node:path";
import test from "node:test";
import { sharingServer, origin } from "../dist/server.js";
import { publish, removePublished } from "../dist/sharing.js";
import { compose, display } from "../dist/content/compose.js";
import { publication } from "../dist/render.js";
import { temp } from "./fixtures.mjs";

const load = (name) => JSON.parse(readFileSync(new URL("../examples/" + name + ".json", import.meta.url)));
const report = display(compose(load("sample"), load("letter")));
async function serve(t, opts = {}) {
  const dir = temp(t);
  const server = sharingServer({ file: join(dir, "reports.sqlite"), ...opts });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => new Promise((resolve) => server.close(resolve)));
  const base = "http://127.0.0.1:" + server.address().port;
  const post = async (payload, headers = {}) =>
    fetch(base + "/api/reports", {
      method: "POST",
      headers: { "content-type": "application/json", ...headers },
      body: JSON.stringify(payload),
    });
  return { dir, server, base, post };
}
test("非本机拒绝无 TLS、凭据和非根路径", () => {
  assert.equal(origin("https://example.org/"), "https://example.org");
  for (const u of [
    "http://example.org",
    "https://a:b@example.org",
    "file:///tmp/dear-human",
    "https://example.org/q",
    "http://localhost.evil.test",
  ])
    assert.throws(() => origin(u));
});
test("本机发布全篇、单页或单卡，社交预览和删除不回传删除令牌", async (t) => {
  const { dir, base } = await serve(t, { token: "private" });
  await assert.rejects(publish(dir, base, report, 3), /401/);
  for (const part of [undefined, "2", "receipt", "badge"]) {
    const visible = publication(report, part);
    const published = await publish(dir, base, visible, 3, "private");
    const { url, id } = published;
    assert.ok(!published.deleteToken);
    const path = join(dir, "receipts", id + ".json");
    const token = JSON.parse(readFileSync(path)).deleteToken;
    if (process.platform !== "win32") assert.equal(statSync(path).mode & 0o777, 0o600);
    const page = await fetch(url);
    assert.equal(page.status, 200);
    const html = await page.text();
    assert.ok(html.includes("og:image"));
    assert.ok(html.includes(`property="og:title" content="Dear Human, ${report.year} · `));
    assert.ok(!html.includes(token));
    if (part === "2") assert.ok(!html.includes(report.persona.name));
    if (part) assert.ok(!html.includes(report.stories[1].title));
    const img = await fetch(url + "/og.png");
    assert.equal(img.headers.get("content-type"), "image/png");
    assert.ok((await img.arrayBuffer()).byteLength > 30000);
    assert.equal((await fetch(base + "/api/reports/" + id, { method: "DELETE" })).status, 403);
    await assert.rejects(removePublished(dir, id, "https://example.invalid"));
    assert.equal(await removePublished(dir, id, base), "已删除");
    assert.equal((await fetch(url)).status, 404);
    assert.equal((await fetch(url + "/og.png")).status, 404);
  }
});
test("过期链接和预览同时消失", async (t) => {
  let now = Date.now();
  const { base, dir } = await serve(t, { now: () => now });
  const link = await publish(dir, base, report, 1);
  assert.equal((await fetch(link.url)).status, 200);
  now += 86400000;
  assert.equal((await fetch(link.url)).status, 404);
  assert.equal((await fetch(link.url + "/og.png")).status, 404);
});
test("服务端拒绝附带事实、凭据、脚本、跨域写入与异常有效期", async (t) => {
  const { post } = await serve(t);
  for (const extra of [
    { report: { ...report, facts: {} } },
    { report: { ...report, persona: { name: "<script>", tagline: "test" } } },
    { report, days: 0 },
    { report, days: 1.5 },
    { report, days: 999 },
  ]) {
    const r = await post(extra);
    assert.equal(r.status, 400);
  }
  assert.equal((await post({ report }, { origin: "https://other.example.org" })).status, 403);
  assert.equal((await post({ report }, { "content-type": "text/plain" })).status, 415);
  assert.equal((await post({ oversize: "a".repeat(70000) })).status, 413);
});
test("限制连续创建请求", async (t) => {
  const { post } = await serve(t, { limit: 1 });
  assert.equal((await post({ report })).status, 201);
  assert.equal((await post({ report })).status, 429);
});

test("同域下载必须显式开启，且只返回指定安装包", async (t) => {
  const closed = await serve(t);
  assert.equal((await fetch(closed.base + "/dear-human.tgz")).status, 404);
  const packageFile = join(temp(t), "release.tgz");
  const bundle = gzipSync("fixture");
  writeFileSync(packageFile, bundle);
  const { base } = await serve(t, { packageFile });
  const r = await fetch(base + "/dear-human.tgz");
  assert.equal(r.headers.get("content-type"), "application/gzip");
  assert.equal(r.headers.get("content-disposition"), 'attachment; filename="dear-human.tgz"');
  assert.deepEqual(Buffer.from(await r.arrayBuffer()), bundle);
  assert.equal((await fetch(base + "/release.tgz")).status, 404);
  assert.equal((await fetch(base + "/reports.sqlite")).status, 404);
  const html = await (await fetch(base)).text();
  assert.ok(!html.includes(packageFile));
  assert.ok(html.includes("$dear-human"));
  assert.ok(html.includes("npm install ./dear-human.tgz"));
});
