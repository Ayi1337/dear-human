import { join } from "node:path";
import { z } from "zod";
import { origin } from "./server.js";
import { privateDir, jsonText, readJson, write } from "./files.js";
import { inspectPublished } from "./content/compose.js";
import type { Published } from "./types.js";
const receipt = z.strictObject({
  id: z.string().regex(/^[\w-]{16}$/),
  url: z.url(),
  deleteToken: z.string().regex(/^[\w-]{32}$/),
  expiresAt: z.iso.datetime(),
});

export async function publish(dir: string, base: string, report: Published, days: number, secret?: string) {
  const host = origin(base);
  privateDir(join(dir, "receipts"));
  const r = await fetch(host + "/api/reports", {
    method: "POST",
    headers: { "content-type": "application/json", ...(secret ? { authorization: "Bearer " + secret } : {}) },
    body: JSON.stringify({ days, report: inspectPublished(report) }),
    redirect: "error",
    signal: AbortSignal.timeout(20000),
  });
  if (!r.ok) throw new Error("发布失败，HTTP " + r.status);
  const saved = receipt.parse(await r.json());
  const url = host + "/s/" + saved.id;
  write(join(dir, "receipts", saved.id + ".json"), jsonText({ ...saved, url }));
  if (saved.url !== url)
    throw new Error(
      "已创建分享 " +
        saved.id +
        "，但返回地址与目标域名不一致。已保留删除凭据，请用原地址执行 unpublish 并检查 PUBLIC_ORIGIN。",
    );
  return { url: saved.url, id: saved.id, expiresAt: saved.expiresAt };
}
export async function removePublished(dir: string, id: string, base: string) {
  if (!receipt.shape.id.safeParse(id).success) throw new Error("无效分享 ID。");
  const saved = receipt.parse(readJson(join(dir, "receipts", id + ".json")));
  const host = origin(base);
  if (saved.id !== id || saved.url !== host + "/s/" + id) throw new Error("分享链接与删除目标不匹配。");
  const r = await fetch(host + "/api/reports/" + id, {
    method: "DELETE",
    headers: { "x-delete-token": saved.deleteToken },
    redirect: "error",
    signal: AbortSignal.timeout(15000),
  });
  if (r.status !== 204 && r.status !== 404) throw new Error("删除失败，HTTP " + r.status);
  return r.status === 204 ? "已删除" : "链接已过期或不存在";
}
