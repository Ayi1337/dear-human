import { readFileSync } from "node:fs";

const faces = [
  ["Text", 710],
  ["Round", 400],
  ["Note", 500],
  ["Strong", 850],
  ["Sprint", 820],
] as const;
const asset = (file: string) => readFileSync(new URL("../web/fonts/" + file, import.meta.url));
let buffers: Buffer[] | undefined;
let styles: string | undefined;
let licenses: string | undefined;
export function fontBuffers() {
  return (buffers ??= faces.map(([name]) => asset("DH" + name + ".ttf")));
}
let known: Set<number> | undefined;
// 只要有一个字不在内置字库里，图片中的整行都会换成系统字体。
export function missingGlyphs(text: string) {
  known ??= new Set(fontBuffers().flatMap(codepoints));
  return [...new Set(text)].filter((c) => !/\s/.test(c) && !known!.has(c.codePointAt(0)!));
}
// 读取字体的 cmap 表。内置字体都用格式 4。
function codepoints(font: Buffer) {
  const tables = Array.from({ length: font.readUInt16BE(4) }, (_, i) => 12 + i * 16);
  const cmap = font.readUInt32BE(tables.find((t) => font.toString("latin1", t, t + 4) === "cmap")! + 8);
  const table = cmap + font.readUInt32BE(cmap + 8),
    size = font.readUInt16BE(table + 6);
  const points: number[] = [];
  for (let i = 0; i < size; i += 2) {
    const last = font.readUInt16BE(table + 14 + i);
    for (let c = font.readUInt16BE(table + 16 + size + i); c <= last; c++) points.push(c);
  }
  return points;
}
export function fontStyles() {
  return (styles ??=
    "text{font-synthesis:none}" +
    faces
      .map(
        ([name, weight], i) =>
          `@font-face{font-family:"DH ${name}";font-weight:${weight};font-style:${name === "Sprint" ? "italic" : "normal"};src:url(data:font/ttf;base64,${fontBuffers()[i].toString("base64")}) format("truetype")}`,
      )
      .join("\n"));
}
export function fontLicenses() {
  return (licenses ??= ["Chill", "WenKai", "Nunito"].map((name) => asset(name + "-OFL.txt").toString()).join("\n"));
}
