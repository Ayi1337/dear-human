export const clients = {
  codex: "Codex",
  claude: "Claude Code",
  agy: "Antigravity",
  gemini: "Gemini CLI",
  opencode: "OpenCode",
  grok: "Grok Build",
  cursor: "Cursor",
  copilot: "GitHub Copilot",
  droid: "Factory Droid",
  amp: "Amp",
  codebuff: "Codebuff",
  goose: "Goose",
  hermes: "Hermes",
  kilo: "Kilo Code",
  kimi: "Kimi Code",
  openclaw: "OpenClaw",
  pi: "Pi",
  qwen: "Qwen Code",
  deepseek: "DeepSeek Harness",
  zcode: "ZCode",
  cline: "Cline",
  roo: "Roo Code",
  workbuddy: "WorkBuddy",
  trae: "Trae CLI",
} as const;
export type Client = keyof typeof clients;
export const clientIds = Object.keys(clients) as Client[];
export const clientName = (source: Client) =>
  source === "grok" ? "grokbuild" : source === "deepseek" ? "dsh" : source;
export const sourceLabels = { ...clients, "cc-switch": "CC Switch", magpie: "Magpie", t3: "T3 Code" };
export const sources = Object.keys(sourceLabels) as (keyof typeof sourceLabels)[];
