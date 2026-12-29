import {
  closeSync,
  existsSync,
  lstatSync,
  mkdirSync,
  openSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { dirname, join } from "node:path";
import { randomUUID } from "node:crypto";
import { appName, pkg, skillDir } from "./config.js";

export function privateDir(path: string) {
  mkdirSync(path, { recursive: true, mode: 0o700 });
}
export function writeFiles(files: Record<string, string | Buffer>) {
  const pending = new Map<string, string>();
  try {
    for (const [path, data] of Object.entries(files)) {
      privateDir(dirname(path));
      if (lstatSync(path, { throwIfNoEntry: false })?.isDirectory()) throw new Error("输出路径是目录 " + path);
      const tmp = path + "." + randomUUID() + ".tmp";
      const fd = openSync(tmp, "wx", 0o600);
      pending.set(tmp, path);
      try {
        writeFileSync(fd, data);
      } finally {
        closeSync(fd);
      }
    }
    // 整批文件写完才逐个替换，避免生成失败时覆盖上一份报告。
    for (const [tmp, path] of pending) {
      renameSync(tmp, path);
      pending.delete(tmp);
    }
  } finally {
    for (const tmp of pending.keys()) rmSync(tmp, { force: true });
  }
}
export function write(path: string, data: string | Buffer) {
  writeFiles({ [path]: data });
}
export const jsonText = (data: unknown) => JSON.stringify(data, null, 2) + "\n";
export function readJson(path: string): unknown {
  try {
    return JSON.parse(readFileSync(path === "-" ? 0 : path, "utf8"));
  } catch {
    throw new Error("找不到文件或 JSON 无效 " + path);
  }
}
export function installSkill(target: string) {
  const dir = join(target, appName);
  if (existsSync(dir)) throw new Error(`目标已有 ${appName}，请另选 --target 目录。`);
  const src = readFileSync(join(skillDir, "SKILL.md"), "utf8");
  const bin = join(pkg, "dist/cli.js");
  const command = "node " + JSON.stringify(bin);
  writeFiles({
    [join(dir, "SKILL.md")]: src.replace(
      "在本项目里用 `node dist/cli.js`（首次先 `npm ci && npm run build`）",
      () => "直接使用 `" + command + "`",
    ),
    [join(dir, "agents/openai.yaml")]: readFileSync(join(skillDir, "agents/openai.yaml")),
  });
  return dir;
}
