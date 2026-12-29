import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";

const bun = !!process.versions.bun;
const [major, minor] = process.versions.node.split(".").map(Number);
if (!bun && (major < 22 || (major === 22 && minor < 16))) {
  console.error("请用 Node.js 22.16 或更高版本运行 npm run --silent agent。");
  process.exit(1);
}

function run(args, stdout = 2) {
  const { error, status } = spawnSync(process.execPath, args, { stdio: ["inherit", stdout, "inherit"] });
  if (error) throw error;
  if (status !== 0) process.exit(status ?? 1);
}

const npm = process.env.npm_execpath;
if (!npm) {
  console.error("请在仓库根目录运行 npm run --silent agent。");
  process.exit(1);
}
if (!existsSync("node_modules"))
  run(
    bun
      ? ["install", "--no-save", "--ignore-scripts"]
      : [npm, "ci", "--include=dev", "--ignore-scripts", "--no-fund", "--no-audit"],
  );
run(bun ? ["run", "build"] : [npm, "run", "build"]);
run(["dist/cli.js", "collect", ...process.argv.slice(2)], 1);
