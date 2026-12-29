import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

export const pkg = fileURLToPath(new URL("../", import.meta.url));
export const { name: appName, version }: { name: string; version: string } = JSON.parse(
  readFileSync(join(pkg, "package.json"), "utf8"),
);
export const skillDir = join(pkg, "skills", appName);

export function setting(key: "PUBLISH_TOKEN" | "PUBLIC_PACKAGE" | "FONT" | "FONT_FILE") {
  return process.env["DEAR_HUMAN_" + key] ?? process.env["WRAPPED_" + key];
}
