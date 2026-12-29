import { existsSync, globSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { setting } from "./config.js";
import { fontBuffers } from "./fonts.js";
import { initWasm, Resvg } from "@resvg/resvg-wasm";

let ready: Promise<void> | undefined;
let fonts: Buffer[] | undefined;
function loadFonts() {
  const windows = join(process.env.WINDIR || "C:/Windows", "Fonts");
  const mac = process.platform === "darwin";
  const options = [
    setting("FONT_FILE"),
    ...(mac
      ? [
          "/System/Library/Fonts/PingFang.ttc",
          ...globSync("/System/Library/AssetsV2/com_apple_MobileAsset_Font*/*.asset/AssetData/PingFang.ttc"),
        ]
      : []),
    join(windows, "msyhbd.ttc"),
    join(windows, "msyh.ttc"),
    "/usr/share/fonts/opentype/noto/NotoSansCJK-Bold.ttc",
    "/usr/share/fonts/opentype/noto/NotoSansCJK-Regular.ttc",
    "/usr/share/fonts/truetype/wqy/wqy-zenhei.ttc",
    "/usr/share/fonts/noto-cjk/NotoSansCJK-Bold.ttc",
  ];
  const cjk = options.find((p) => p && existsSync(p));
  return [...fontBuffers(), ...(cjk ? [readFileSync(cjk)] : [])];
}

export async function rasterize(svg: string) {
  ready ??= initWasm(readFileSync(new URL(import.meta.resolve("@resvg/resvg-wasm/index_bg.wasm"))));
  await ready;
  fonts ??= loadFonts();
  const renderer = new Resvg(svg, {
    font: { fontBuffers: fonts, defaultFontFamily: setting("FONT") || "DH Round" },
  });
  try {
    const image = renderer.render();
    try {
      return Buffer.from(image.asPng());
    } finally {
      image.free();
    }
  } finally {
    renderer.free();
  }
}
