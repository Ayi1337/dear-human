import { atelier } from "./ink.js";
import type { Figure } from "./types.js";

export function figureSvg(f: Figure, year: number, w = 1000, h = 780, landscape = false, live = false) {
  const { ink, ivory, purple, tones, type, box, line, path, star, close, cue } = atelier(live);
  const items: string[] = [];
  function row(name: string, build: () => void) {
    const start = items.length;
    build();
    if (live) items.push(cue(name, items.splice(start).join("")));
  }
  const two = (n: number) => String(n).padStart(2, "0");
  if (f.kind === "heat") {
    const columns = landscape ? 4 : 3,
      cw = w / columns,
      ch = (h - 58) / (12 / columns),
      tw = (cw - 86) / 7,
      th = (ch - 12) / 6;
    const x0 = landscape ? 73 : 76;
    const colors = ["#e7d8b5", "#c9bcff", "#a184fd", "#7446ee", "#361073"];
    const first = Date.UTC(year, 0, 1);
    for (let m = 0; m < 12; m++) {
      const x = (m % columns) * cw,
        y = 1 + Math.floor(m / columns) * ch;
      const start = Date.UTC(year, m, 1),
        offset = (new Date(start).getUTCDay() + 6) % 7;
      items.push(type(x + 1, y + th * 1.36, two(m + 1), 47, x0 - 13, "start", ink, 0.05, true));
      for (let d = 0; d < new Date(Date.UTC(year, m + 1, 0)).getUTCDate(); d++) {
        const i = Math.round((start - first) / 86400000) + d,
          category = f.tiles[i];
        const xx = x + x0 + ((d + offset) % 7) * tw,
          yy = y + Math.floor((d + offset) / 7) * th;
        const fill = category === "." ? "none" : colors[Number(category)];
        const title =
          m +
          1 +
          " 月 " +
          (d + 1) +
          " 日  ·  " +
          (category === "." ? "范围外" : ["无记录", "有点忙", "忙", "很忙", "忙翻了"][Number(category)]);
        items.push(
          `<g data-day="${i}"><title>${title}</title>${box(xx, yy, tw - 3.6, th - 3.4, 4, category === "." ? "#fff5d1" : fill, category === "." ? 1.5 : 0, "#d3bd80")}</g>`,
        );
      }
    }
    const y = h - 39;
    items.push(
      box(6, y, 29, 27, 4, "#fff5d1", 2, "#bda76e"),
      type(47, y + 25, "范围外", 27, 120),
      box(192, y, 29, 27, 4, colors[0], 0),
      type(232, y + 25, "无记录", 27, 120),
    );
    items.push(type(w - 246, y + 24, "少", 28, 50));
    for (let i = 1; i <= 4; i++) items.push(box(w - 240 + 40 * i, y, 32, 28, 4, colors[i], 0));
    items.push(type(w - 33, y + 24, "多", 28, 37));
  } else if (f.kind === "race") {
    const ls = f.legend ?? [],
      cols = ls.length <= 4 ? ls.length : ls.length <= 6 ? 3 : 4;
    const small = ls.length > 8;
    const legH = ls.length ? Math.ceil(ls.length / cols) * (small ? 41 : 49) + 24 : 0,
      step = (h - legH) / f.rows.length;
    ls.forEach((t, i) => {
      const cell = w / cols,
        x = cell * (i % cols),
        y = Math.floor(i / cols) * (small ? 41 : 49) + 6;
      items.push(box(x + 3, y, 35, 31, 7, tones[i], 3.3), type(x + 49, y + 27, t, 31, cell - 56, "start", ink, 0.029));
    });
    f.rows.forEach((r, i) =>
      row("row", () => {
        const hh = Math.min(52, step * 0.62),
          cy = legH + step * (i + 0.5),
          x0 = 82,
          W = w * 0.47,
          top = cy - hh / 2;
        items.push(type(2, cy + 14, two(parseInt(r.label) || i + 1), 44, 64, "start", ink, 0.04, true));
        const mix = f.bands?.[i] ?? [(r.amount ?? 0) / 100, 1 - (r.amount ?? 0) / 100];
        let x = x0;
        items.push(box(x, top, W, hh, 8, ivory, 0));
        row("mix", () =>
          mix.forEach((fraction, k) => {
            const width = Math.min(w, Math.max(0, Math.min(x0 + W - x, fraction * W)));
            if (width > 0) {
              items.push(box(x, top, width, hh, Math.min(6, width / 3), ls.length ? tones[k] : k ? ivory : purple, 0));
              if (x !== x0 && width > 5) items.push(line(x, top, x, top + hh, 2));
              x += width;
            }
          }),
        );
        items.push(box(x0, top, W, hh, 8, "none", 4));
        const x1 = x0 + W + 20;
        if (f.rows[i - 1]?.value !== r.value) items.push(star(x1 + 17, cy, 18));
        items.push(
          type(x1 + 46, cy + 11, r.value, Math.min(36, step * 0.51), w - x1 - 180, "start", ink, 0.025),
          type(w - 3, cy + 12, r.amount + "%", Math.min(38, step * 0.58), 130, "end", ink, 0.04),
        );
        items.push(
          `<rect x="1" y="${cy - step / 2}" width="${w - 3}" height="${step}" fill="transparent" stroke="none" data-month="${parseInt(r.label) || i + 1}"/>`,
        );
      }),
    );
  } else if (f.kind === "hours") {
    const step = (h - 47) / f.rows.length,
      dx = w / 24;
    f.rows.forEach((r, i) =>
      row("row", () => {
        const y = step * i,
          base = y + step - 14,
          hi = r.series.indexOf(Math.max(...r.series)),
          barH = Math.max(12, step - 112);
        items.push(
          type(1, y + 39, r.label, 40, w * 0.55),
          type(w - 5, y + 42, r.value, 55, w * 0.38, "end", ink, 0.053, true),
        );
        for (let j = 0; j < 24; j++) {
          const bh = Math.max(3, (barH * r.series[j]) / 100);
          items.push(
            box(
              dx * j + 1,
              base - bh,
              dx - 5,
              bh,
              Math.min(6, bh / 2),
              j === hi ? ink : r.series[j] ? ["#ff798e", purple, "#2a946e"][i] : "#d4d1d1",
              j === hi ? 3 : 0,
            ),
          );
        }
        items.push(line(0, base + 2, w, base + 2, 3.5));
        if (hi > 1 && hi < 22) items.push(star(dx * (hi + 0.48), base - barH - 21, 16));
      }),
    );
    for (let k = 0; k <= 24; k += 3)
      items.push(type(k * dx, h - 5, two(k), 31, 52, k === 0 ? "start" : k === 24 ? "end" : "middle", ink, 0.029));
  } else if (f.kind === "months") {
    const step = w / 12,
      bottom = h - 64,
      peak = f.series.indexOf(100);
    const right = peak < 6;
    items.push(type(right ? w - 12 : 8, 49, "最高   " + f.peak, 41, w * 0.62, right ? "end" : "start"));
    f.series.forEach((v, i) =>
      row("month", () => {
        const x = step * i + 5,
          bh = v ? ((h - 137) * v) / 100 : 0;
        if (v)
          items.push(
            box(x, bottom - bh, step - 11, bh, Math.min(10, bh / 2), i === peak ? purple : ivory, Math.min(5, bh / 2)),
          );
        else items.push(line(x + step * 0.3, bottom - 20, x + step * 0.6, bottom - 20, 5, "#877591"));
        if (i === peak) items.push(star(x + (step - 11) / 2, bottom - bh - 36, 28));
        items.push(type(x + step * 0.42, bottom + 48, two(i + 1), 38, step - 8, "middle", ink, 0.045, true));
      }),
    );
    items.push(line(3, bottom + 1, w - 4, bottom + 1, 6));
  } else if (f.kind === "bars" || f.kind === "ratio") {
    const step = h / f.rows.length,
      max = f.rows.every((r) => r.value.endsWith("%")) ? 100 : Math.max(1, ...f.rows.map((r) => r.amount));
    f.rows.forEach((r, i) =>
      row("row", () => {
        const cy = i * step + step * 0.43,
          ht = Math.min(53, step * 0.36),
          amount = (w * r.amount) / max,
          fs = Math.min(49, step * 0.36);
        items.push(
          type(4, cy - 4, r.label, fs, w * 0.62),
          type(w - 5, cy - 4, r.value, fs * 1.07, w * 0.36, "end", ink, 0.039, true),
        );
        items.push(box(5, cy + 14, w - 11, ht, ht / 2, ivory, 0));
        if (amount > 0)
          items.push(box(5, cy + 14, Math.max(4, (amount * (w - 11)) / w), ht, ht / 2, tones[[1, 0, 2, 4, 3][i]], 0));
        items.push(box(5, cy + 14, w - 11, ht, ht / 2, "none", 4));
      }),
    );
  } else {
    const step = h / f.rows.length;
    f.rows.forEach((r, i) =>
      row("row", () => {
        const y = (i + 0.5) * step;
        items.push(
          type(0, y + 18, r.label, 46, w * 0.43),
          type(w - 4, y + 18, r.value, 55, w * 0.54, "end", ink, 0.05, true),
        );
        if (i + 1 < f.rows.length) items.push(path(`M0 ${y + step / 2}h${w}`, "none", 4));
      }),
    );
  }
  return close(w, h, items.join(""), f.title);
}
