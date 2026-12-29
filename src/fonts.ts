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
