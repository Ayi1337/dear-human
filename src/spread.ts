import type { Report } from "./types.js";
import { atelier } from "./ink.js";
import { figureSvg } from "./figure.js";
export function paperColor(s: Report["stories"][number], colors: Record<string, string>) {
  const shades: Record<string, string> = {
    tiles: "#ffe9a5",
    ribbon: "#b7f7dc",
    terminal: "#dbccff",
    alarm: "#ffadbf",
    ping: "#b8caff",
    silence: "#ffccdd",
    badge: "#ffdf91",
    museum: "#ffc9a8",
    film: "#baebfa",
    duet: "#ffcfda",
    boom: "#afdbff",
    tree: "#b3f4db",
    half: "#ffdf98",
    climb: "#bddefe",
    residents: "#c9f7dd",
    sprint: "#b2f0ff",
    holiday: "#ffbdb3",
    rostrum: "#ffdc8d",
    loop: "#bae6fe",
    rank: "#c9efa0",
    battle: "#d2f5ab",
  };
  return (s.scene && shades[s.scene]) || colors[s.art];
}
export function spread(
  s: Report["stories"][number],
  year: number,
  image: string,
  wide = false,
  extra = 0,
  live = false,
) {
  const f = s.figure;
  if (!f) return "";
  const kit = atelier(live);
  const {
    cue,
    ink,
    ivory,
    gold,
    purple,
    berry,
    orange,
    mint,
    sky,
    type,
    box,
    disc,
    path,
    line,
    turn,
    at,
    swish,
    spark,
    star,
    rays,
    seal,
    label,
    close,
  } = kit;
  const extended = !wide && ["heat", "race", "hours", "months"].includes(f.kind) ? extra : 0;
  const W = wide ? 1760 : 1080,
    H = wide ? 870 : 1280 + extended;
  const parts: string[] = [];
  const out = (...items: string[]) => parts.push(...items);
  const group = (name: string, ...items: string[]) => out(cue(name, items.join("")));
  const d = (a: number, b: number) => (wide ? a : b);
  const txt = (
    x: number,
    y: number,
    t: string | number,
    sz: number,
    width: number,
    align = "start",
    color = ink,
    k = 0.043,
    ital = false,
  ) => type(x, y, t, sz, width, align, color, k, ital);
  const mid = (x: number, y: number, t: string | number, sz: number, w: number, c = ink, k = 0.05, ital = false) =>
    txt(x, y, t, sz, w, "middle", c, k, ital);
  const title = (x: number, y: number, w: number, sz = 128, align = "start", c = ink) =>
    cue("title", txt(x, y, s.title, sz, w, align, c, 0.073));
  const rows = "rows" in f ? f.rows : [];
  const r = (n: number) => rows[n] ?? { value: "", label: "" };
  const digits =
    s.value >= 1e6 && s.unit.includes("Token")
      ? s.value >= 1e8
        ? (s.value / 1e8).toFixed(2) + " 亿"
        : (s.value / 1e4).toFixed(1) + " 万"
      : s.format === "clock"
        ? new Date(s.value * 1000).toISOString().slice(11, 19)
        : s.value.toLocaleString("en-US", { maximumFractionDigits: 3 });
  const metric = digits + (s.unit.startsWith("%") ? "%" : "");
  const unit = s.unit.replace(/^%\s*/, "");
  const picture = (x: number, y: number, w: number, angle = 0) =>
    cue(
      "art",
      turn(
        x + w / 2,
        y + w * 0.4,
        angle,
        `<image x="${x}" y="${y}" width="${w}" height="${w * 0.8}" xlink:href="${image}"/>`,
      ),
    );
  const body = (x: number, y: number, w: number, size = 45, align = "start", color = ink) => {
    if (y > 1040) y += extended;
    const lines = s.body.split("\n");
    const dy = Math.min(size * 1.44, (H - y - 15) / Math.max(lines.length - 1, 1));
    const fit = Math.min(size, ...lines.map((t) => w / Math.max(1, kit.units(t))));
    return lines.map((t, i) => cue("line", txt(x, y + i * dy, t, fit, w, align, color, 0.028))).join("");
  };
  const inline = (x: number, y: number, w: number, size: number, fill = ink) => {
    const unitSize = Math.min(size * 0.45, (w * 0.47) / Math.max(kit.units(unit), 1));
    const free = w - unitSize * kit.units(unit) - 26;
    const n = Math.min(size, free / kit.units(metric));
    const span = kit.units(metric) * n;
    return cue(
      "metric",
      swish(x + 6, y + 12, span) +
        txt(x, y, metric, n, free, "start", fill, 0.052, true) +
        txt(x + span + 23, y, unit, unitSize, w - span - 26, "start", fill, 0.055),
    );
  };
  const artText = (x: number, y: number, w: number, value: string, caption: string, c = ink) => {
    const span = Math.min(w, kit.units(value) * 215);
    return cue(
      "metric",
      swish(x - span / 2, y + 15, span) +
        mid(x, y, value, 215, w, c, 0.055, true) +
        mid(x, y + 102, caption, 71, w, c, 0.057),
    );
  };
  const chart = (x: number, y: number, w: number, h: number) =>
    figureSvg(f, year, w, h + extended, wide, live).replace(
      "<svg ",
      `<svg x="${x}" y="${y}" width="${w}" height="${h + extended}" `,
    );
  const tag = (x: number, y: number, w: number, t: string, deg = 0, fill = ivory) =>
    cue(
      "tag",
      turn(
        x + w * 0.5,
        y + 42,
        deg,
        box(x + 6, y + 9, w, 81, 4, ink, 0) +
          box(x, y, w, 81, 4, fill, 5) +
          mid(x + w / 2, y + 57, t, 45, w - 40, ink, 0.046),
      ),
    );
  const crook = (x: number, y: number, k = 1) => at(x, y, k, path("M0 0Q43 73 164 19M136 10l29 8-15 29", "none", 7));
  const dotGrid = (
    x: number,
    y: number,
    w: number,
    h: number,
    amt: number,
    color = purple,
    columns = 20,
    lines = 5,
  ) => {
    const items = [];
    const dx = w / columns,
      dy = h / lines;
    for (let i = 0; i < columns * lines; i++) {
      const px = x + (i % columns) * dx,
        py = y + Math.floor(i / columns) * dy;
      items.push(box(px, py, dx * 0.86, dy * 0.85, Math.min(dx, dy) * 0.19, i < amt ? color : ivory, 2.5));
    }
    return cue("meter", items.join(""));
  };
  const ring = (x: number, y: number, rad: number, percent: number, fg: string, fg2 = ivory) => {
    const angle = (2 * Math.PI * Math.min(100, percent)) / 100,
      sw = rad * 0.44,
      arc = rad - sw / 2;
    return cue(
      "ring",
      disc(x, y, arc, "none", sw, fg2) +
        (percent <= 0
          ? ""
          : percent >= 100
            ? disc(x, y, arc, "none", sw, fg)
            : `<path d="M${x} ${y - arc}A${arc} ${arc} 0 ${percent > 50 ? 1 : 0} 1 ${x + Math.sin(angle) * arc} ${y - Math.cos(angle) * arc}" fill="none" stroke="${fg}" stroke-width="${sw}" stroke-linecap="butt"/>`) +
        disc(x, y, rad, "none", 6) +
        disc(x, y, rad - sw, "none", 6),
    );
  };
  const bubble = (x: number, y: number, w: number, h: number, t: string, deg = 0) =>
    cue(
      "bubble",
      turn(
        x + w / 2,
        y + h / 2,
        deg,
        path(
          `M${x + w * 0.09} ${y + h * 0.84} Q${x - w * 0.08} ${y + h * 0.58} ${x + w * 0.05} ${y + h * 0.19} Q${x + w * 0.13} ${y - h * 0.055} ${x + w * 0.42} ${y + h * 0.06} Q${x + w * 0.84} ${y - h * 0.095} ${x + w * 0.94} ${y + h * 0.14} Q${x + w * 1.08} ${y + h * 0.44} ${x + w * 0.94} ${y + h * 0.81} Q${x + w * 0.81} ${y + h * 1.065} ${x + w * 0.2} ${y + h * 0.91} L${x + w * 0.025} ${y + h * 1.09} Z`,
          ivory,
          7,
        ) +
          swish(x + w * 0.19, y + h * 0.77, w * 0.61) +
          type(x + w * 0.5, y + h * 0.665, t, h * 0.54, w * 0.803, "middle", ink, 0.068, false, true),
      ),
    );
  const tower = (
    x: number,
    y: number,
    w: number,
    h: number,
    value: string,
    number: string,
    foot: string,
    color: string,
  ) => {
    return cue(
      "tower",
      box(x, y, w, h, 12, color, 6) +
        line(x + 18, y + 12, x + w - 18, y + 12, 3, ivory) +
        mid(x + w / 2, y + 75, value, 44, w - 25) +
        mid(x + w / 2, y + 149, number, 70, w - 24, ink, 0.049, true) +
        mid(x + w / 2, y + 206, foot, 36, w - 25, ink, 0.022),
    );
  };
  const motif = f.kind === "heat" ? "tiles" : f.kind === "race" ? "ribbon" : f.kind === "months" ? "skyline" : s.scene;
  const bgArt = d(711, 446);
  const split = (headline: string) => {
    const chars = Array.from(headline);
    const preferred = chars.indexOf("，") + 1;
    const cut = preferred > 1 && preferred < chars.length - 1 ? preferred : Math.ceil(chars.length / 2);
    return [chars.slice(0, cut).join("").trim(), chars.slice(cut).join("").trim()];
  };
  switch (motif) {
    case "tiles": {
      const [first, last] = s.title === "AI 全年考勤表" ? ["AI 全年", "考勤表"] : split(s.title);
      const a = d(90, 50);
      if (wide) {
        out(
          cue("title", txt(a, 160, first, 122, 540, "start", ink, 0.078)),
          swish(77, 337, 468),
          cue("title", txt(a, 308, last, 149, 508, "start", ink, 0.076)),
          picture(67, 357, 425),
          seal(487, 578, 114, metric + " 天"),
          chart(675, 45, 1042, 798),
          body(68, 765, 574, 41),
        );
      } else {
        out(
          cue("title", txt(46, 158, first, 148, 515, "start", ink, 0.076)),
          swish(49, 324, 506),
          cue("title", txt(47, 308, last, 155, 515, "start", ink, 0.076)),
          picture(586, -8, 448),
          seal(900, 243, 121, metric + " 天"),
          chart(42, 392, 996, 722),
          body(540, 1182, 980, 47, "middle"),
        );
      }
      break;
    }
    case "ribbon": {
      const [first, last] = split(s.title);
      if (wide) {
        out(
          cue("title", txt(57, 157, first, 158, 485, "start", ink, 0.078)),
          swish(67, 367, 383),
          cue("title", txt(54, 334, last, 173, 468, "start", ink, 0.076)),
          rays(412, 232, 1.38),
          inline(66, 557, 465, 208),
          body(66, 693, 467, 39),
          chart(583, 32, 1123, 800),
        );
      } else {
        out(
          swish(52, 222, 640),
          cue("title", txt(48, 199, s.title, 184, 716, "start", ink, 0.079)),
          seal(913, 136, 116, "换冠 " + metric + " 次"),
          chart(52, 286, 974, 822),
          body(540, 1186, 967, 45, "middle"),
        );
      }
      break;
    }
    case "terminal": {
      const x = d(682, 56),
        y = d(35, 290),
        w = d(1001, 966),
        h = d(640, 643);
      out(bubble(d(48, 55), d(88, 28), d(587, 967), d(243, 222), s.title, -4));
      group(
        "terminal",
        turn(
          x + w / 2,
          y + h / 2,
          -1.4,
          box(x + 12, y + 17, w, h, 57, ink, 5) +
            box(x, y, w, h, 57, ivory, 8) +
            box(x + 27, y + 115, w - 54, h - 144, 32, ink, 0) +
            [berry, gold, mint].map((c, i) => disc(x + 78 + i * 74, y + 61, 23, c, 5)).join("") +
            (r(0).label === "人类输入"
              ? txt(x + w - 51, y + 78, "人类发来 " + r(0).value + "消息", 42, w * 0.56, "end", ink, 0.028)
              : "") +
            cue("wake", txt(x + 55, y + 200, ">_  CODEX", 37, w * 0.75, "start", mint, 0.012, true)) +
            cue("counter", txt(x + 55, y + 438, metric, 248, w * 0.535, "start", ivory, 0.065, true)) +
            cue("peek", txt(x + w * 0.615, y + 421, unit, 89, w * 0.318, "start", ivory, 0.056)) +
            swish(x + 67, y + 467, w * 0.44) +
            cue("prompt", txt(x + 59, y + 552, r(2).label + "   " + r(2).value, 38, w * 0.64, "start", mint, 0.012)),
        ),
      );
      out(picture(d(105, 573), d(343, 715), d(485, 431), -6), rays(d(550, 900), d(437, 232), 0.85));
      if (wide) out(body(698, 770, 970, 49));
      else out(body(55, 1137, 952, 49));
      break;
    }
    case "skyline": {
      out(title(54, d(145, 123), d(1052, 975), 118), inline(56, d(394, 398), d(938, 964), 236));
      if (wide) out(picture(1168, 12, 510), body(1138, 577, 555, 36), chart(57, 449, 1002, 387));
      else out(picture(666, 421, 347), body(53, 552, 596, 43), chart(55, 713, 967, 508));
      break;
    }
    case "half": {
      const x = d(520, 540),
        y = d(428, 599),
        radius = d(356, 304),
        pct = "amount" in r(0) ? parseFloat(r(0).value) : 50;
      out(
        ring(x, y, radius, pct, purple),
        cue("fraction", mid(x, y + 18, r(0).value, 124, radius * 0.96, ink, 0.055, true)),
        mid(x, y + 81, r(0).label, 46, radius * 0.81),
      );
      if (wide)
        out(
          picture(35, 536, 384),
          title(923, 197, 778, 103),
          inline(954, 451, 692, 247),
          tag(1144, 533, 484, r(1).label + "  " + r(1).value, 4),
          body(957, 725, 729, 43),
        );
      else
        out(
          title(540, 141, 973, 115, "middle"),
          picture(43, 647, 324),
          tag(588, 877, 438, r(1).label + "  " + r(1).value, 4),
          inline(313, 1067, 702, 122),
          body(540, 1154, 985, 46, "middle"),
        );
      break;
    }
    case "price": {
      const x = d(65, 77),
        y = d(171, 284),
        w = d(1030, 921),
        h = d(503, 524),
        prefix = unit.includes("美元") ? "US$" : "";
      out(
        title(49, d(125, 155), d(1056, 963), d(115, 128)),
        cue(
          "bill",
          turn(
            x + w / 2,
            y + h / 2,
            -4,
            box(x + 14, y + 18, w, h, 27, ink, 6) +
              box(x, y, w, h, 27, ivory, 8) +
              box(x + 27, y + 28, w - 54, h - 56, 16, "none", 3) +
              txt(x + 53, y + 98, unit === "美元估价" ? "用量估价" : unit, 48, w - 158) +
              line(x + 51, y + 130, x + w - 51, y + 130, 4) +
              swish(x + 74, y + 337, w * 0.72) +
              cue("counter", mid(x + w / 2, y + 302, prefix + " " + metric, 166, w - 119, ink, 0.046, true)) +
              txt(x + 52, y + h - 77, year + "  /  DEAR HUMAN", 34, w - 230, "start", ink, 0.03, true) +
              disc(x + w - 109, y + h - 110, 62, gold, 4) +
              mid(x + w - 109, y + h - 88, "$", 70, 75),
          ),
        ),
      );
      if (wide) out(picture(1076, 148, 646), body(64, 767, 994, 49));
      else out(picture(596, 750, 453), spark(894, 222, 51), body(52, 1147, 963, 49));
      break;
    }
    case "battle": {
      const y = d(347, 425);
      out(
        title(W / 2, d(133, 136), W - 128, 115, "middle"),
        bubble(d(62, 37), y - 178, d(642, 430), 231, "只是", -6),
        bubble(d(1047, 603), y - 184, d(650, 434), 233, "全部", 6),
        cue("match", mid(W / 2, y - 12, "VS", d(103, 71), d(208, 110), ink, 0.059, true)),
      );
      out(picture(d(50, 580), d(439, 524), d(478, 471)), seal(d(1360, 847), d(489, 501), d(89, 76), "胜"));
      out(
        artText(d(884, 301), d(524, 728), d(645, 462), metric, "个文件有改动"),
        body(d(567, 53), d(788, 1112), d(1041, 969), 49),
      );
      out(
        txt(
          d(569, 55),
          d(690, 968),
          r(0).label + " " + r(0).value + "    ·    " + r(1).label + " " + r(1).value,
          42,
          d(949, 965),
        ),
      );
      break;
    }
    case "podium": {
      const champions = rows.slice(0, 3);
      if (champions.length < 2) {
        out(
          title(51, 155, W - 123),
          picture(d(950, 249), 205, bgArt),
          artText(d(512, 536), d(479, 793), 800, metric, unit),
          body(64, H - 113, W - 135),
        );
        break;
      }
      const x = d(589, 38),
        y = d(799, 1011),
        w = d(1126, 1004),
        count = champions.length,
        dx = w / count;
      const order = count === 3 ? [1, 0, 2] : [1, 0];
      out(title(d(53, 539), d(137, 130), d(806, 970), 109, wide ? "start" : "middle"));
      if (wide) out(inline(56, 369, 485, 186), picture(63, 403, 387), body(52, 778, 509, 41));
      else out(inline(54, 324, 532, 170), picture(617, 137, 398));
      order.forEach((idx, i) => {
        const c = champions[idx],
          height = (idx === 0 ? 448 : idx === 1 ? 321 : 247) * d(1.12, 1),
          x0 = x + dx * i;
        const [v, days] = c.value.split("  ·  ");
        out(tower(x0, y - height, dx - 7, height, c.label, v, days ?? "", [gold, ivory, orange][idx]));
        if (idx === 0)
          group("flag", star(x0 + dx / 2, y - height - 81, 58), rays(x0 + dx / 2 + 75, y - height - 95, 0.74));
        else group("place", mid(x0 + dx / 2, y - height - 30, "#" + (idx + 1), 54, 142, ink, 0.045, true));
      });
      if (!wide) out(body(540, 1129, 968, 49, "middle"));
      break;
    }

    case "overtake": {
      const x = d(824, 58),
        y = d(187, 529),
        width = d(843, 967),
        rise = d(241, 206);
      out(title(53, d(131, 138), d(714, 963), 115));
      if (wide) out(artText(396, 414, 621, metric, unit), picture(225, 576, 342));
      else out(inline(57, 377, 613, 197), picture(693, 174, 322));
      const checkered = (x: number, y: number, h: number) => {
        const rows = [];
        for (let i = 0; i < Math.round(h / 26); i++)
          for (let j = 0; j < 2; j++) rows.push(box(x + 26 * j, y + 26 * i, 26, 26, 0, (i + j) % 2 ? ink : ivory, 0));
        return rows.join("");
      };
      group("flag", turn(x + width - 35, y, -4, checkered(x + width - 55, y - 32, rise * 2 + 34)));
      const hi = Math.max(...rows.map((t) => ("amount" in t ? Number(t.amount) : 0)), 1);
      rows.slice(0, 2).forEach((a, i) => {
        const top = y + i * rise,
          l = (width - 120) * ("amount" in a ? Number(a.amount) / hi : 0.8);
        group(
          "scores",
          txt(x, top + 46, a.label, 49, width * 0.55),
          txt(x + width - 111, top + 46, a.value, 57, width * 0.35, "end", ink, 0.049, true),
        );
        group(
          "finish",
          box(x, top + 80, width - 116, 64, 16, ivory, 4),
          cue("fill", box(x, top + 80, l, 64, 15, i ? berry : purple, 4)),
        );
        for (let j = 0; j < 3; j++)
          group("hatch", line(x + 25 + j * 25, top + 129, x + 42 + j * 25, top + 94, 7, ivory));
      });
      out(body(d(841, 60), d(742, 1124), d(766, 970), 45));

      break;
    }
    case "climb": {
      out(title(58, d(150, 132), d(853, 953), 122));
      const x = d(720, 45),
        length = d(991, 980),
        base = d(789, 1049),
        width = length / 3;
      if (wide) out(artText(380, 472, 650, metric, unit), body(62, 689, 644, 40));
      else out(inline(52, 359, 704, 194), body(540, 1153, 980, 47, "middle"));
      rows.forEach((a, i) => {
        const h = 177 + 135 * i,
          xx = x + width * i;
        group(
          "step",
          box(xx, base - h, width + 1, h, 6, [ivory, "#ac98ff", gold][i], 7),
          mid(xx + width / 2, base - h + 63, a.label, 39, width - 34),
          mid(xx + width / 2, base - h + 136, a.value, 49, width - 32),
        );
      });
      out(
        picture(x + length - width - 50, base - 447 - width * 0.89, width * 1.17, -4),
        cue(
          "glide",
          path(`M${x + 21} ${base - 255}q${width * 0.97} -370 ${width * 1.69} -326l-52-57m52 57-63 31`, "none", 10),
        ),
        spark(x + 116, base - 544, 38),
      );
      break;
    }
    case "duet": {
      out(title(d(56, 540), d(140, 137), d(1288, 964), 123, wide ? "start" : "middle"));
      if (wide) out(inline(63, 355, 587, 200), picture(89, 394, 456), body(692, 786, 1001, 45));
      else out(inline(76, 345, 665, 158), picture(802, 176, 222), body(540, 1140, 965, 47, "middle"));
      const left = d(665, 48),
        w = d(1003, 984),
        y = d(225, 475),
        radius = d(188, 202);
      rows.slice(0, 2).forEach((a, i) => {
        const x = left + w * (0.25 + 0.5 * i),
          cy = y + radius;
        out(
          ring(x, cy, radius, parseFloat(a.value), i ? purple : berry),
          cue("fraction", mid(x, cy + 23, a.value, 80, radius * 0.988, ink, 0.058, true)),
          mid(x, cy + radius + 66, a.label, 41, w * 0.485),
        );
      });
      out(crook(left + w * 0.396, y + 2 * radius + 95, 0.95));
      break;
    }
    case "rank": {
      const k = d(69, 52);
      if (wide)
        out(title(52, 176, 646, 125), inline(54, 364, 624, 200), picture(129, 421, 426), body(727, 755, 949, 46));
      else out(title(k, 145, 982, 112), inline(k, 334, 652, 170), picture(737, 179, 301), body(51, 1132, 969, 46));
      const x = d(751, 56),
        y = d(64, 483),
        sz = d(939, 964),
        step = d(592, 559) / Math.max(rows.length, 1);
      const max = Math.max(...rows.map((t) => ("amount" in t ? Number(t.amount) : 0)), 1);
      rows.forEach((a, i) => {
        const yy = y + i * step + step * 0.67,
          l = sz * ("amount" in a ? Number(a.amount) / max : 0.4);
        if (i === 0) group("highlight", box(x - 12, yy - step * 0.62, sz + 14, step * 0.84, 13, gold, 0));
        group(
          "ranking",
          txt(x, yy, "0" + (i + 1), 50, 82, "start", ink, 0.06, true),
          txt(x + 109, yy, a.label, 54, sz * 0.49),
          txt(x + sz - 12, yy, a.value, 62, sz * 0.376, "end", ink, 0.06, true),
          line(x, yy + step * 0.24, x + sz, yy + step * 0.24, 3),
          line(x, yy + step * 0.24, x + Math.max(l, 2), yy + step * 0.24, 10, purple),
        );
      });
      break;
    }
    case "badge": {
      const x = d(790, 129),
        y = d(122, 272),
        w = d(849, 828),
        h = 571;
      out(title(d(52, 541), d(180, 133), d(737, 985), 119, wide ? "start" : "middle"));
      if (wide) out(artText(385, 429, 644, metric, unit), body(55, 711, 689, 41));
      else out(inline(81, 1011, 918, 167), body(540, 1146, 986, 45, "middle"));
      group(
        "pass",
        turn(
          x + w / 2,
          y + h / 2,
          6,
          path(`M${x + w * 0.33} ${y - 90}l${w * 0.16} 206 ${w * 0.19} -206`, "none", 45, ink) +
            path(`M${x + w * 0.33} ${y - 90}l${w * 0.16} 206 ${w * 0.19} -206`, "none", 26, purple) +
            box(x + 13, y + 18, w, h, 41, ink, 0) +
            box(x, y, w, h, 41, ivory, 8) +
            box(x + w * 0.38, y + 32, w * 0.24, 31, 15, ink, 0) +
            txt(x + 46, y + 168, "Claude Code", 91, w - 94, "start", ink, 0.068, true) +
            line(x + 42, y + 195, x + w - 43, y + 195, 5) +
            picture(x + 13, y + 211, 327) +
            txt(x + 344, y + 328, r(0).label, 73, w - 368) +
            cue("counter", txt(x + 342, y + 454, r(0).value, 142, w - 380, "start", purple, 0.065, true)) +
            dotGrid(x + 48, y + 493, w - 88, 29, Math.round(parseFloat(r(0).value) * 0.4), purple, 40, 1),
        ),
      );
      break;
    }
    case "tree": {
      const cx = d(1074, 540),
        top = d(42, 219),
        step = d(276, 290);
      out(title(d(47, 539), d(155, 134), d(714, 982), 115, wide ? "start" : "middle"));
      if (wide) out(inline(51, 380, 602, 197), body(48, 577, 574, 44));
      else out(body(cx, 1154, 991, 46, "middle"));
      const y = top + 50;
      group(
        "branch",
        line(cx, y + 20, cx, y + step * 1.84, 8),
        line(cx - step, y + step - 111, cx + step, y + step - 111, 8),
      );
      [-1, 0, 1].forEach((i) => {
        const x = cx + i * step;
        group(
          "bot",
          line(x, y + step - 111, x, y + step, 8),
          disc(x, y + step, 58, ivory, 7),
          box(x - 41, y + step - 21, 82, 46, 13, ink, 0),
          disc(x - 14, y + step, 6, ivory, 0),
          disc(x + 14, y + step, 6, ivory, 0),
        );
      });
      out(
        label(cx - 208, y - 39, 416, 88, r(0).value + r(0).label),
        tag(cx - 203, top + 151, 406, metric + " 个 AI 助手", -3, gold),
        picture(cx - 277, top + step + 124, 558),
        seal(cx + 303, top + step + 292, 114, "二级 " + r(2).value),
      );
      break;
    }
    case "museum": {
      const x = d(890, 185),
        y = d(75, 211),
        w = d(748, 698),
        height = d(697, 628);
      out(title(d(51, 540), d(165, 137), d(816, 965), 127, wide ? "start" : "middle"));
      if (wide) out(artText(418, 432, 706, metric, unit), body(59, 717, 723, 45));
      else out(inline(62, 1042, 931, 152), body(540, 1164, 974, 46, "middle"));
      const framed =
        box(x + 13, y + 15, w, height, 4, ink, 6) +
        box(x, y, w, height, 2, "#ffbd38", 8) +
        box(x + 16, y + 16, w - 32, height - 32, 1, "none", 4) +
        box(x + 44, y + 44, w - 88, height - 88, 1, ivory, 6);
      out(
        cue(
          "frame",
          turn(
            x + w / 2,
            y + height / 2,
            -3,
            framed +
              picture(x + 73, y + 58, w - 146) +
              label(
                x + 86,
                y + height - 134,
                w - 172,
                74,
                r(0).label === "有署名"
                  ? parseInt(r(0).value)
                    ? "有署名 " + r(0).value
                    : "画师签名    __________"
                  : f.title,
              ),
          ),
        ),
        rays(x + w - 8, y + 45, 0.92),
      );
      break;
    }
    case "film": {
      const x = d(53, 20),
        y = d(218, 427),
        w = W - 2 * x,
        h = d(402, 430);
      out(title(d(51, 540), d(143, 137), d(1384, 972), 121, wide ? "start" : "middle"));
      const film = [box(x, y, w, h, 9, ink, 0)];
      for (let i = 0; i < Math.floor(w / 55); i++)
        film.push(
          box(x + i * 55 + 10, y + 12, 33, 22, 4, ivory, 0),
          box(x + i * 55 + 10, y + h - 34, 33, 22, 4, ivory, 0),
        );
      const midW = wide ? 565 : 430;
      const width = (w - midW - 72) / 2;
      const xp = x + 20;
      film.push(
        box(xp, y + 50, width, h - 100, 11, "#fdd2db", 0),
        box(xp + width + 16, y + 50, midW, h - 100, 11, gold, 0),
        box(xp + width + midW + 32, y + 50, width, h - 100, 11, "#dcd3ff", 0),
      );
      const left = xp + width * 0.5,
        right = xp + width * 1.5 + midW + 32;
      const whole = f.kind === "ratio" ? f.rows[0].amount + f.rows[1].amount : s.value;
      const burst = r(0).label === "最快十分钟";
      film.push(
        mid(left, y + h * 0.4, burst ? "整轮" : "当月总数", 38, width - 27),
        cue("left", mid(left, y + h * 0.64, whole.toLocaleString("en-US") + " 次", 77, width - 31, ink, 0.061, true)),
        mid(right, y + h * 0.4, r(1).label, 39, width - 29),
        cue("right", mid(right, y + h * 0.64, r(1).value, 74, width - 27, ink, 0.058, true)),
        cue("middle", mid(W / 2, y + h * 0.566, metric, 166, midW - 22, ink, 0.059, true)),
        mid(W / 2, y + h * 0.747, burst ? "最快十分钟" : r(0).label, 47, midW - 42),
      );
      group("film", turn(W / 2, y + h / 2, -3.5, film.join("")));
      if (wide) out(picture(1316, 548, 388), body(70, 762, 1132, 50));
      else out(picture(634, 158, 404), tag(79, 267, 472, f.title, -5), body(536, 1074, 969, 48, "middle"));
      break;
    }

    case "waves":
    case "daybreak": {
      const many = motif === "daybreak";
      const col = d(many ? 1060 : 1049, 971);
      if (wide) {
        const x = many ? 1162 : 54;
        out(
          title(x, 143, 543, 98),
          inline(x, 340, 546, 153),
          picture(x + 49, 391, 404),
          body(x, 761, 533, 40),
          chart(many ? 41 : 663, 47, col, 774),
        );
      } else {
        out(
          title(51, 129, 974, 118),
          inline(57, 308, 664, 148),
          picture(780, 170, 250),
          chart(53, 410, col, 628),
          body(54, 1131, 978, 45),
        );
      }
      break;
    }
    case "holiday": {
      const x = d(923, 96),
        y = d(130, 289),
        w = d(691, 787),
        height = d(610, 564);
      const crimson = "#ed514a";
      out(title(53, 143, d(800, 971), 116), spark(x + w - 10, y + 16, 57));
      const card =
        box(x + 22, y + 25, w, height, 37, ink, 5) +
        box(x, y, w, height, 37, ivory, 7) +
        box(x + 3, y + 3, w - 6, 128, 34, crimson, 0) +
        box(x + 4, y + 70, w - 8, 65, 0, crimson, 0) +
        mid(x + w / 2, y + 91, r(0).label, 59, w - 150, ivory, 0.052) +
        box(x + 92, y - 29, 44, 87, 21, gold, 6) +
        box(x + w - 149, y - 29, 44, 87, 21, gold, 6) +
        cue("counter", mid(x + w / 2, y + 354, metric, 192, w - 72, ink, 0.05, true)) +
        mid(x + w / 2, y + 445, unit, 55, w - 73) +
        cue("hero", mid(x + w * 0.5, y + height - 50, r(0).value + " Token", 43, w - 68, crimson));
      group("calendar", turn(x + w / 2, y + height / 2, 5, card));
      if (wide)
        out(
          picture(79, 165, 599, -4),
          tag(587, 545, 497, r(1).label + "   " + r(1).value, -7, gold),
          body(58, 750, 755, 46),
        );
      else
        out(
          picture(689, 748, 360),
          tag(65, 939, 571, r(1).label + "    " + r(1).value, -5, gold),
          body(51, 1143, 983, 45),
        );
      break;
    }
    case "lag":
    case "sprint": {
      const quick = rows.length === 3,
        clock = r(1).value;
      const p = quick ? clock : metric + " 次",
        sz = d(223, 178);
      if (wide) {
        out(
          title(46, 150, 1155, 136),
          picture(1215, 23, 496, 5),
          swish(68, 448, 995),
          cue("duration", txt(58, 411, p, sz, 1097, "start", ink, 0.056, true)),
        );
      } else {
        out(
          title(51, 158, 985, 135),
          picture(596, 158, 403),
          spark(120, 418, 70),
          rays(373, 283, 1.15),
          swish(58, 688, 893),
          cue("duration", mid(535, 654, p, sz, 974, ink, 0.059, true)),
        );
      }
      const y = d(581, 840),
        left = d(128, 117),
        right = W - left;
      group("timeline", line(left, y, right, y, 8), disc(left, y, 23, gold, 7), disc(right, y, 23, purple, 7));
      const first = r(0),
        last = r(rows.length - 1);
      out(
        txt(left - 43, y - 48, first.label, 42, 479),
        txt(right + 43, y - 48, last.label, 42, 478, "end"),
        txt(left - 49, y + 84, first.value, 60, d(693, 450)),
        txt(right + 49, y + 84, last.value, 60, d(604, 450), "end"),
        cue("bolt", at(W / 2 - 41, y - 64, 0.94, path("M66 0 2 79h45l-14 58 66-82H57Z", gold, 6))),
        body(W / 2, d(758, 1087), d(1288, 987), 48, "middle"),
      );
      break;
    }
    case "residents": {
      const x = d(61, 54),
        width = d(963, 945),
        y = d(151, 550);
      const pool = s.value <= 12;
      const count = pool ? s.value : 1;
      const cols = count <= 3 ? Math.max(1, count) : count <= 8 ? 3 : 4;
      const lines = Math.ceil(count / cols);
      const dx = width / cols,
        dy = Math.min(218, 449 / Math.max(lines, 1));
      out(title(d(1095, 53), d(152, 143), d(620, 973), 122));
      out(
        txt(
          x + 11,
          y - 42,
          r(0).label + "  " + r(0).value + "   →   " + r(1).label + "  " + r(1).value,
          44,
          width - 22,
        ),
      );
      if (!count) out(artText(x + width / 2, y + 204, width * 0.8, "0", "其他模型的份额"));
      for (let i = 0; i < count; i++) {
        const u = x + (i % cols) * dx,
          v = y + Math.floor(i / cols) * dy,
          ww = dx - 25,
          hh = dy - 24;
        const slip =
          box(u + 7, v + 9, ww, hh, 15, ink, 4) +
          box(u, v, ww, hh, 15, ivory, 6) +
          line(u + 24, v + hh * 0.38, u + ww - 22, v + hh * 0.38, 3) +
          txt(u + 23, v + hh * 0.277, "AI  /  " + year, 24, ww * 0.61, "start", ink, 0.039, true) +
          star(u + ww - 37, v + hh * 0.19, 17) +
          mid(
            u + ww / 2,
            v + hh * 0.86,
            pool ? "#" + String(i + 1).padStart(2, "0") : metric + " 单",
            hh * 0.51,
            ww - 35,
            ink,
            0.056,
            true,
          );
        group("ticket", turn(u + ww / 2, v + hh / 2, i % 2 ? 3 : -3, slip));
      }
      if (wide)
        out(artText(1402, 398, 573, metric, "单留给其他模型"), picture(1182, 523, 385, -2), body(61, 726, 999, 46));
      else out(inline(57, 371, 615, 229), picture(704, 173, 314), body(56, 1136, 975, 45));
      break;
    }

    case "boom": {
      const cx = d(490, 529),
        cy = d(401, 534),
        rad = d(374, 389);
      let sp = "";
      for (let i = 0; i < 36; i++) {
        const a = (i * Math.PI) / 18,
          rr = rad * (i % 2 ? 0.78 : 1);
        sp += (i ? "L" : "M") + (cx + Math.cos(a) * rr * 1.15) + " " + (cy + Math.sin(a) * rr * 0.79);
      }
      if (wide) out(title(971, 166, 738, 108), body(966, 729, 716, 44));
      else out(title(61, 144, 971, 127), body(58, 1141, 978, 44));
      group(
        "burst",
        turn(
          cx,
          cy,
          -6,
          path(sp + "Z", gold, 9) +
            cue("counter", mid(cx, cy + 34, metric, 205, rad * 1.52, ink, 0.063, true)) +
            mid(cx, cy + 124, unit, 56, rad * 1.43),
        ),
      );
      out(picture(d(40, 634), d(572, 664), d(343, 391), -2), chart(d(981, 59), d(241, 832), d(709, 584), d(382, 246)));
      break;
    }
    case "silence": {
      const cx = d(538, 540),
        cy = d(462, 531),
        radius = d(327, 314);
      out(
        cue("silhouette", disc(cx, cy, radius, ink, 0)),
        cue("silhouette", disc(cx, cy, radius * 0.576, "#ffccdd", 0)),
        picture(cx - radius * 0.76, cy - radius * 0.59, radius * 1.54),
      );
      out(turn(cx, cy, -9, tag(cx - 216, cy + radius - 68, 433, metric + " " + unit, 0, ivory)));
      const x = d(932, 40);
      if (wide) out(title(x, 208, 758, 96), body(x, 680, 740, 45));
      else out(title(537, 134, 991, 121, "middle"), body(538, 1143, 975, 46, "middle"));
      const y = d(371, 940),
        w = d(735, 987);
      out(
        cue("track", line(x + 7, y + 35, x + w - 8, y + 35, 5)),
        disc(x + 12, y + 35, 15, ink, 0),
        disc(x + w - 19, y + 35, 15, ink, 0),
        txt(x, y, r(0).label, 43, w * 0.47),
        txt(x + w, y, r(2).label, 43, w * 0.47, "end"),
        txt(x, y + 123, r(0).value, 61, w * 0.47, "start", ink, 0.045, true),
        txt(x + w, y + 123, r(2).value, 61, w * 0.47, "end", ink, 0.045, true),
      );
      break;
    }
    case "scale": {
      const x = d(764, 58),
        top = d(103, 426),
        width = d(935, 954),
        room = d(618, 600);
      const max = Math.max(...rows.map((t) => ("amount" in t ? Number(t.amount) : 0)), 1);
      const gap = width / rows.length;
      out(title(d(52, 535), d(155, 138), d(685, 977), 116, wide ? "start" : "middle"));
      if (wide) out(inline(58, 353, 632, 156), picture(123, 389, 405, -5), body(57, 762, 658, 43));
      else out(inline(61, 336, 630, 166), picture(708, 150, 313), body(55, 1154, 977, 44));
      rows.forEach((v, i) => {
        const left = x + i * gap + 18,
          bottom = top + room - 64,
          height = Math.max(6, (room - 162) * ("amount" in v ? Number(v.amount) / max : 1));
        group(
          "column",
          box(left, bottom - height, gap - 36, height, 7, i === 1 ? purple : i === 0 ? ivory : orange, 6),
          mid(left + gap / 2 - 18, bottom - height - 26, v.value, 52, gap - 39),
          mid(left + gap / 2 - 18, bottom + 64, v.label, 40, gap - 28),
        );
      });
      group("separator", line(x - 4, top + room - 64, x + width + 9, top + room - 64, 7));
      break;
    }
    case "alarm": {
      const cx = d(534, 487),
        cy = d(493, 639),
        rad = d(313, 329);
      const clock: string[] = [];
      clock.push(
        path("M-260 325l95-123m330 0 95 123", "none", 39),
        path("M-170-260C-131-467 131-467 170-260", "none", 18),
        box(-44, -349, 88, 57, 18, ivory, 8),
      );
      for (const side of [-1, 1]) {
        clock.push(
          cue(
            "bell",
            turn(211 * side, -245, 43 * side, path(`M${211 * side - 122} -246a122 115 0 0 1 244 0Z`, "#ff573e", 11)),
          ),
        );
      }
      clock.push(disc(0, 0, 320, "#f95647", 10), disc(0, 0, 281, ivory, 9));
      for (let i = 0; i < 60; i++)
        clock.push(
          cue("minutes", turn(0, 0, i * 6, line(0, -256, 0, i % 5 === 0 ? -219 : -244, i % 5 === 0 ? 13 : 4))),
        );
      clock.push(swish(-173, 78, 343), cue("timer", mid(0, 47, r(1).label, 142, 454, ink, 0.066, true)));
      group("clock", turn(cx, cy, -9, at(cx, cy, rad / 320, clock.join(""))));
      out(picture(d(643, 596), d(479, 729), d(446, 451), 4), rays(d(894, 887), d(274, 369), 1.25));
      const zero = f.kind === "bars" && f.rows[1]?.amount === 0;
      if (wide)
        out(
          title(966, 192, 754, 133),
          zero ? artText(1337, 421, 596, "0", "Token 入账") : inline(1021, 414, 620, 246),
          body(986, 650, 706, 45),
        );
      else
        out(
          title(541, 147, 980, 134, "middle"),
          body(54, 1157, 978, 44),
          tag(61, 999, 411, zero ? "0 Token 入账" : metric + " " + unit, -3, gold),
        );
      break;
    }
    case "ping": {
      const x = d(52, 59),
        y = d(186, 271),
        width = d(1104, 964);
      out(title(54, d(132, 156), d(1236, 987), 124));
      group(
        "alert",
        box(x + 11, y + 12, width, 332, 51, ink, 0),
        box(x, y, width, 332, 51, ivory, 8),
        disc(x + 73, y + 69, 33, mint, 4),
        path(`M${x + 62} ${y + 54}l20 15-20 15`, "none", 7),
        txt(x + 130, y + 86, "Codex", 49, width * 0.42),
        txt(x + width - 47, y + 82, unit, 41, width * 0.43, "end", ink, 0.028),
        cue("counter", mid(x + width / 2, y + 260, metric, 186, width - 119, ink, 0.057, true)),
      );
      const yy = y + 426;
      const paired = r(2).label === "相隔";
      const tick = (delta: number) =>
        new Date((Math.floor(s.value / 60) + delta) * 60000).toISOString().slice(11, 16) + ":00";
      group("ruler", line(x + 1, yy, x + width, yy, 5));
      for (let i = 0; i <= 60; i++)
        group("second", line(x + (i * width) / 60, yy - 7, x + (i * width) / 60, yy + (i % 10 === 0 ? 32 : 13), 3));
      out(
        cue("hand", disc(x + ((s.value % 60) / 60) * width, yy, 22, gold, 6)),
        txt(x, yy + 82, paired ? tick(0) : r(0).value, 37, width * 0.33),
        txt(x + width, yy + 82, paired ? tick(1) : r(2).value, 37, width * 0.33, "end"),
      );
      if (paired) {
        const tail = 60 - (s.value % 60);
        const endX = x + (width * (s.value % 60)) / 60;
        const align = tail <= 30 ? "end" : "start";
        group(
          "timeLeft",
          txt(endX + (tail <= 30 ? -30 : 30), yy - 32, "还差 " + tail + " 秒", 39, width * 0.4, align, ink, 0.03),
        );
        const a = d(1231, 62),
          b = d(622, 865),
          w = d(445, 558),
          h = d(165, 193);
        group(
          "posting",
          turn(
            a + w / 2,
            b + h / 2,
            -3,
            box(a + 9, b + 10, w, h, 21, ink, 0) +
              box(a, b, w, h, 21, gold, 6) +
              mid(a + w / 2, b + h * 0.32, r(2).value + "后 · Token 入账", d(34, 41), w - 47) +
              cue("posted", mid(a + w / 2, b + h * 0.84, r(1).value, d(76, 96), w - 45, ink, 0.052, true)),
          ),
        );
      }
      out(picture(d(1191, 657), d(173, 828), d(546, 356), 4), body(54, d(769, 1163), d(paired ? 1080 : 1353, 965), 45));
      break;
    }
    case "off": {
      if (wide) {
        out(
          picture(45, 113, 845),
          bubble(898, 40, 751, 236, s.title, -3),
          inline(961, 546, 646, 226),
          body(945, 720, 709, 47),
        );
      } else {
        out(
          bubble(55, 31, 963, 252, s.title, -3),
          picture(120, 299, 839),
          tag(615, 871, 364, metric + " " + unit, -6, gold),
          body(538, 1114, 972, 52, "middle"),
        );
      }
      break;
    }

    case "keypress":
    case "typing": {
      const tiny = motif === "keypress",
        cx = d(590, 540),
        top = d(190, 364),
        count = tiny ? Math.max(1, Math.min(5, parseInt(r(0).value) || 1)) : 2;
      const tw = d(1032, 938),
        gap = tw / count;
      out(title(54, 142, d(1102, 959), 112));
      for (let i = 0; i < count; i++) {
        const x = cx - tw / 2 + i * gap + 8;
        const key =
          box(x, top + 27, gap - 19, 174, 31, ink, 7) +
          box(x, top, gap - 19, 179, 30, tiny ? ivory : i ? gold : ivory, 8) +
          box(x + 19, top + 17, gap - 57, 140, 24, "none", 3) +
          mid(x + (gap - 19) / 2, top + 124, tiny ? "*" : i ? "续" : "继", 101, gap - 63);
        group("key", turn(x + gap / 2, top + 76, (i % 2 ? 1 : -1) * 3, key));
      }
      if (wide) out(picture(1135, 103, 569), inline(86, 647, 922, 181), body(85, 763, 1250, 47));
      else out(picture(656, 603, 355), artText(348, 804, 601, metric, unit), body(54, 1115, 967, 48));
      out(tag(d(1274, 631), d(646, 182), d(387, 382), tiny ? r(0).value : "出现 " + r(1).value, 5, gold));
      break;
    }
    case "retake":
    case "replay": {
      const x = d(540, 532),
        y = d(432, 573),
        radius = d(327, 314);
      group("reel", disc(x, y, radius, ivory, 7), disc(x, y, radius - 32, "none", 4));
      for (let i = 0; i < 24; i++) group("hole", turn(x, y, 15 * i, disc(x, y - radius + 17, 7, ink, 0)));
      out(picture(x - 245, y - 187, 494), turn(x, y, -12, tag(x - 271, y + 163, 542, metric + " " + unit, 0, gold)));
      if (wide)
        out(
          title(946, 252, 733, 99),
          body(943, 568, 723, 48),
          tag(
            993,
            333,
            581,
            motif === "retake" ? r(0).value + " 编辑   ×   " + r(1).value + " 看图" : r(0).label + "  " + r(0).value,
            4,
          ),
        );
      else out(title(49, 147, 975, 118), spark(134, 488, 51), rays(878, 351, 1.07), body(55, 1107, 975, 50));
      break;
    }
    case "recovered": {
      const left = d(60, 54),
        top = d(235, 294),
        w = d(970, 974);
      out(title(50, 136, d(1122, 972), 114));
      group(
        "invoice",
        turn(
          left + w / 2,
          top + 194,
          -4,
          box(left + 12, top + 15, w, 426, 22, ink, 0) +
            box(left, top, w, 426, 22, ivory, 8) +
            box(left + 26, top + 25, w - 52, 375, 0, "none", 4) +
            txt(left + 65, top + 111, "CLAUDE  /  " + year, 48, w - 150, "start", ink, 0.03, true) +
            line(left + 51, top + 145, left + w - 51, top + 145, 5) +
            cue(
              "counter",
              txt(left + 60, top + 326, r(0).value + "  +  " + r(1).value, 139, w - 119, "start", ink, 0.054, true),
            ),
        ),
      );
      out(
        picture(d(1079, 530), d(193, 679), d(578, 442), 3),
        tag(d(1123, 67), d(639, 855), 431, r(2).value + " 记录", -5, gold),
      );
      out(body(66, d(756, 1140), d(968, 970), 46));
      break;
    }
    case "winners":
    case "twin":
    case "session": {
      const three = rows.length === 3,
        dx = d(509, 963),
        top = d(256, 358);
      out(title(50, d(140, 138), d(1160, 964), 116));
      if (wide) out(inline(57, 441, 603, 156), picture(84, 499, 395));
      else out(inline(62, 282, 918, 122));
      const width = d(995, dx),
        base = d(168, top + 60),
        x = d(690, 62);
      rows.forEach((a, i) => {
        const yy = base + i * (three ? 185 : 259);
        const color = [ivory, gold, ivory][i];
        const note =
          box(x, yy, width, 137, 13, color, 6) +
          mid(x + 70, yy + 86, "0" + (i + 1), 45, 91, ink, 0.053, true) +
          line(x + 134, yy + 25, x + 134, yy + 112, 3) +
          txt(x + 165, yy + 82, a.label, 38, width * 0.35) +
          txt(x + width - 25, yy + 86, a.value, 55, width * 0.432, "end");
        group("note", turn(x + width / 2, yy + 74, i % 2 === 0 ? -1.5 : 2, note));
      });
      out(body(x, d(766, 1113), width, 46));
      break;
    }
    case "spines":
    case "tools": {
      const books = motif === "spines",
        x = d(725, 60),
        y = d(82, 463),
        width = d(944, 954),
        height = d(609, 571),
        dy = height / rows.length;
      if (wide) out(title(65, 162, 587, 92), inline(58, 325, 585, 146), picture(90, 373, 417), body(59, 753, 617, 43));
      else out(title(49, 152, 984, 107), inline(54, 352, 624, 169), picture(714, 171, 300), body(56, 1130, 978, 48));
      rows.forEach((a, i) => {
        const top = y + dy * i;
        if (books) {
          const dx = [0, 42, 19, 11, 32][i];
          group(
            "book",
            box(x + dx + 7, top + 10, width - 77, dy - 8, 14, ink, 1),
            box(x + dx, top, width - 77, dy - 8, 14, [gold, ivory, sky, mint, ivory][i], 6),
            line(x + dx + 29, top + 5, x + dx + 29, top + dy - 12, 5),
            line(x + dx + 44, top + 5, x + dx + 44, top + dy - 12, 3),
            txt(x + dx + 82, top + dy * 0.62, a.label, 48, width * 0.45),
            txt(x + dx + width - 114, top + dy * 0.63, a.value, 51, width * 0.3, "end"),
          );
        } else {
          group(
            "drawer",
            box(x, top, width, dy - 7, 18, i === 0 ? gold : ivory, 7),
            box(x + width * 0.425, top + 18, width * 0.15, 16, 8, ink, 0),
            disc(x + 67, top + dy * 0.56, 17, ink, 0),
            txt(x + 113, top + dy * 0.669, a.label, 51, width * 0.54),
            txt(x + width - 43, top + dy * 0.692, a.value, 60, width * 0.3, "end", ink, 0.047, true),
          );
        }
      });
      break;
    }
    case "score": {
      const x = d(67, 45),
        y = d(242, 426),
        width = W - x * 2,
        dx = (width - 57) / 2,
        height = d(361, 380);
      out(title(49, 149, d(1331, 979), 124));
      rows.forEach((a, i) => {
        const left = x + (dx + 57) * i,
          cx = left + dx / 2;
        group(
          "board",
          box(left + 10, y + 12, dx, height, 27, ink, 0),
          box(left, y, dx, height, 27, i ? ivory : gold, 7),
          mid(cx, y + 94, a.label, 55, dx - 47),
          line(left + 27, y + 130, left + dx - 27, y + 130, 4),
          mid(cx, y + height - 53, a.value, 161, dx - 47, ink, 0.061, true),
        );
        for (const side of [left + 42, left + dx - 42]) out(disc(side, y + 131, 10, ink, 0));
      });
      group(
        "versus",
        disc(W / 2, y + height * 0.53, 63, ink, 0),
        mid(W / 2, y + height * 0.53 + 17, "VS", 51, 95, ivory, 0.024, true),
      );
      if (wide) out(body(57, 751, 1146, 49), picture(1355, 575, 336));
      else out(inline(52, 1015, 579, 159), picture(702, 810, 304), body(55, 1141, 976, 48));
      break;
    }
    case "parallel": {
      const left = d(694, 51),
        width = d(1012, 976),
        center = d(388, 723);
      if (wide)
        out(title(52, 179, 638, 112), inline(53, 367, 529, 213), picture(112, 432, 363), body(559, 776, 1140, 41));
      else out(title(48, 150, 985, 111), inline(58, 392, 591, 163), picture(676, 184, 311), body(52, 1129, 964, 48));
      rows.slice(0, 2).forEach((v, i) => {
        const cx = left + width * (0.25 + i * 0.51);
        group(
          "watch",
          box(cx - 50, center - 227, 100, 83, 12, i ? berry : sky, 7),
          disc(cx, center, 212, i ? berry : sky, 7),
          disc(cx, center, 179, ivory, 6),
        );
        for (let k = 0; k < 12; k++)
          group("hands", turn(cx, center, k * 30, line(cx, center - 161, cx, center - 143, 6)));
        group(
          "elapsed",
          mid(cx, center + 27, v.value, 67, 267),
          mid(cx, center + 285, i ? "画笔总工时" : "挂钟走了", 45, 421),
        );
      });
      break;
    }
    case "booth": {
      const x = d(849, 78),
        y = d(103, 263),
        w = d(810, 924);
      out(title(46, 144, d(763, 982), 128));
      out(
        box(x, y, w, 543, 15, ivory, 7),
        box(x + 46, y + 131, w - 92, 375, 9, "#c9eaff", 6),
        picture(x + w / 2 - 226, y + 131, 452),
      );
      for (let i = 0; i < 9; i++)
        group(
          "awning",
          box(x - 10 + (i * (w + 20)) / 9, y - 12, (w + 20) / 9, 142, 19, i % 2 === 0 ? berry : ivory, 6),
        );
      out(tag(x + 14, y + 459, 381, "OPEN   /   " + year, -5, gold));
      if (wide) out(artText(410, 433, 590, metric, unit), body(60, 713, 723, 47));
      else out(inline(65, 1003, 895, 185), body(58, 1130, 967, 45));
      break;
    }
    case "contact": {
      const x = d(890, 186),
        y = d(53, 272);
      out(title(52, 147, d(774, 982), 118));
      for (const deg of [-12, 10, 0]) group("print", turn(x + 360, y + 319, deg, box(x, y, 710, 642, 13, ivory, 7)));
      group(
        "exposure",
        box(x + 41, y + 40, 626, 474, 3, "#d7ceff", 4),
        picture(x + 81, y + 46, 560, 1),
        mid(x + 354, y + 595, "Read  ×  " + metric, 60, 544, ink, 0.058, true),
      );
      if (wide) out(artText(407, 445, 590, metric, unit), body(49, 711, 695, 48));
      else out(body(540, 1131, 963, 47, "middle"));
      break;
    }
    case "overlap": {
      const cx = d(1118, 540),
        cy = d(393, 649),
        rad = 311;
      if (wide) out(title(46, 159, 598, 92), inline(55, 341, 570, 166), picture(97, 384, 400), body(61, 781, 698, 42));
      else out(title(68, 147, 948, 109), inline(61, 311, 953, 148), body(50, 1128, 983, 46));
      out(
        cue("sides", disc(cx - 164, cy, rad, sky, 7)),
        cue("sides", disc(cx + 164, cy, rad, berry, 7)),
        cue(
          "join",
          path(`M${cx} ${cy - 264}A311 311 0 0 0 ${cx} ${cy + 264}A311 311 0 0 0 ${cx} ${cy - 264}Z`, gold, 6),
        ),
      );
      rows.forEach((r, i) => {
        const x = cx + (i - 1) * 298;
        group("section", mid(x, cy - 27, r.label, 45, 215), mid(x, cy + 70, r.value, 68, 207));
      });
      break;
    }
    case "midnight": {
      const y = d(254, 366),
        left = d(54, 57),
        w = (W - 2 * left) / 2;
      out(
        title(56, 145, d(1350, 972), 125),
        box(left, y, w * 2, 344, 30, ink, 0),
        cue("split", box(left + w, y, w, 344, 28, ivory, 6)),
        cue("yesterday", mid(left + w * 0.5, y + 160, "昨天", d(154, 128), w - 83, ivory, 0.062, true)),
        cue("today", mid(left + w * 1.5, y + 160, "今天", d(154, 128), w - 80, ink, 0.062, true)),
        cue("yesterday", mid(left + w * 0.5, y + 278, "上一句", 53, w - 108, ivory)),
        cue("today", mid(left + w * 1.5, y + 278, "下一句", 53, w - 108)),
        seal(W / 2, y + 271, 89, metric + " 秒"),
      );
      if (wide) out(body(58, 723, 1181, 56), picture(1312, 553, 369));
      else out(picture(618, 763, 411), tag(51, 904, 427, "跨日  " + r(0).value, -5, gold), body(51, 1156, 968, 50));
      break;
    }
    case "switch": {
      const a = d(684, 55),
        top = d(47, 404),
        w = d(1013, 961);
      if (wide) out(title(49, 176, 633, 101), inline(55, 346, 559, 168), picture(94, 397, 391), body(57, 745, 641, 48));
      else out(title(53, 158, 983, 127), inline(53, 324, 619, 198), picture(737, 179, 268), body(52, 1124, 968, 46));
      out(tag(a + 61, top + 74, 373, "Codex", -4, ivory), tag(a + w - 509, top + 478, 491, "Claude Code", 4, ivory));
      out(
        path(
          `M${a + 105} ${top + 270} Q${a + 185} ${top + 550} ${a + w - 532} ${top + 517}m-69-53 69 53-57 62`,
          "none",
          16,
          purple,
        ),
        path(
          `M${a + w - 130} ${top + 366} Q${a + w - 165} ${top + 92} ${a + 519} ${top + 116}m64-63-64 63 77 54`,
          "none",
          16,
          ink,
        ),
      );
      out(seal(a + w * 0.487, top + 315, 132, "往返 " + r(1).value, -9));
      break;
    }
    case "slope": {
      const x = d(747, 54),
        y = d(83, 452),
        w = d(925, 975),
        h = d(546, 474);
      if (wide)
        out(title(57, 159, 611, 110), inline(59, 352, 588, 166), picture(130, 410, 372), body(58, 771, 639, 48));
      else out(title(56, 160, 970, 119), inline(61, 335, 661, 184), picture(770, 183, 243), body(53, 1155, 974, 48));
      out(txt(x, y, "首周", 48, 305), txt(x + w, y, "第三、四周", 48, 343, "end"), line(x, y + 34, x + w, y + 34, 4));
      const pts = rows.slice(0, 2).map((row) => row.value.split("→").map((t) => parseFloat(t) || 0)),
        max = Math.max(1, ...pts.flat());
      pts.forEach(([v, z], i) => {
        const left = x + 148,
          right = x + w - 161,
          top = y + 91,
          bottom = y + h,
          dy = (bottom - top) / max;
        const y1 = bottom - dy * v,
          y2 = bottom - dy * z,
          c = i === 1 ? purple : "#d32858";
        group(
          "trend",
          line(left, y1, right, y2, 15, c),
          disc(left, y1, 17, c, 3),
          disc(right, y2, 17, c, 3),
          txt(left - 22, y1 + 11, v + "%", 44, 122, "end", ink, 0.044),
          txt(right + 25, y2 + 11, z + "%", 44, 125),
        );
        out(label(x + i * (w * 0.5 + 15), y + h + 63, w * 0.5 - 15, 76, r(i).label, c));
      });
      break;
    }
    case "charge": {
      const w = d(636, 366),
        h = d(328, 361),
        y = d(246, 375);
      out(title(48, d(165, 140), W - 128, 125));
      rows
        .filter((_, i) => i !== 1)
        .forEach((a, i) => {
          const x = i ? W - w - 102 : 58;
          const pct = Math.min(100, Math.max(0, parseFloat(a.value) || 0));
          group(
            "battery",
            box(x + w - 8, y + h * 0.29, 38, h * 0.42, 7, ink, 0),
            box(x, y, w, h, 27, ivory, 8),
            cue("bar", box(x + 19, y + 18, ((w - 38) * pct) / 100, h - 36, 11, i ? mint : berry, 0)),
            mid(x + w / 2, y + h * 0.63, a.value, d(144, 110), w - 67, ink, 0.048, true),
          );
        });
      const center = W / 2 - 11;
      group(
        "bolt",
        turn(
          center,
          y + h * 0.5,
          7,
          at(center - 46, y + h * 0.5 - 101, 1.51, path("M63 0 0 82h43l-7 50 66-75H61Z", gold, 6)),
        ),
      );
      if (wide) out(body(68, 733, 1197, 51), tag(1276, 667, 372, metric + " 秒", 4));
      else out(picture(609, 769, 386), inline(69, 1005, 445, 231), body(54, 1154, 976, 45));
      break;
    }
    case "contactSheet": {
      const x = d(844, 62),
        y = d(173, 467),
        w = d(800, 960),
        n = Math.min(10, Math.max(1, s.value));
      out(title(57, d(141, 145), d(849, 966), 110), inline(65, 321, d(625, 899), 175));
      for (let i = 0; i < n; i++) {
        const cx = x + w * 0.5,
          cy = y + 239,
          rot = (i - (n - 1) / 2) * Math.min(18, 47 / n);
        const left = cx - 252 + (i - (n - 1) * 0.5) * Math.min(162, 315 / n);
        const face =
          box(left, cy - 233, 500, 517, 7, ivory, 6) +
          box(left + 31, cy - 203, 438, 370, 8, berry, 4) +
          mid(left + 243, cy + 250, "100%", 72, 355);
        const art = i === n - 1 ? picture(left + 63, cy - 175, 372) : "";
        group("photo", turn(cx, cy + 190, rot, face + art));
      }
      if (wide) out(body(55, 596, 655, 46));
      else out(body(54, 1147, 968, 48));
      break;
    }
    case "lights": {
      const x = d(812, 80),
        y = d(176, 337),
        w = d(834, 920),
        dx = w / 3;
      out(title(52, 150, d(752, 969), 115));
      group(
        "signals",
        turn(
          x + w * 0.5,
          y + 211,
          -3,
          box(x + 14, y + 17, w, 347, 72, ink, 0) +
            box(x, y, w, 347, 72, ink, 6) +
            rows
              .map(
                (v, i) =>
                  disc(x + dx * (i + 0.5), y + 142, dx * 0.341, [berry, gold, mint][i], 4, ivory) +
                  mid(x + dx * (i + 0.5), y + 298, v.value, 41, dx - 14, ivory, 0.03),
              )
              .join(""),
        ),
      );
      if (wide) out(picture(123, 183, 554), inline(860, 732, 742, 151), body(61, 746, 714, 51));
      else out(inline(54, 951, 600, 194), picture(667, 741, 340), body(50, 1147, 987, 49));
      break;
    }

    case "rostrum": {
      const x = 57,
        w = W - x * 2,
        y = d(404, 574),
        dx = w / rows.length;
      out(
        title(x, d(156, 131), d(1056, 979), 128),
        inline(x, d(331, 353), d(931, 658), 155),
        picture(d(1253, 743), d(0, 184), d(424, 278)),
      );
      rows.forEach((v, i) => {
        const cx = x + dx * (i + 0.5);
        group(
          "medal",
          star(cx, y + 29, 42, [gold, ivory, orange][i]),
          mid(cx, y + 129, v.label, 50, dx - 17),
          mid(cx, y + 220, v.value, 69, dx - 27, ink, 0.047, true),
        );
        if (i) out(line(x + dx * i, y + 10, x + dx * i, y + 265, 4));
      });
      out(body(W * 0.5, d(743, 1094), W - 130, 51, "middle"));
      break;
    }
    case "loop": {
      const x = d(769, 92),
        y = d(89, 452),
        w = d(898, 875),
        height = d(689, 576),
        step = height / rows.length;
      out(title(53, d(151, 140), d(622, 973), 117));
      if (wide) out(inline(52, 376, 623, 175), picture(86, 418, 397), body(56, 777, 645, 41));
      else out(inline(51, 319, 636, 154), picture(761, 178, 249), body(52, 1143, 977, 46));
      group("spine", line(x + 46, y + step / 2, x + 46, y + height - step * 0.5, 8));
      rows.forEach((a, i) => {
        const top = y + i * step;
        group(
          "stop",
          disc(x + 47, top + step * 0.5, 45, [ivory, ivory, gold][i], 6),
          mid(x + 47, top + step * 0.5 + 17, i + 1, 50, 69, ink, 0.045, true),
          txt(x + 152, top + step * 0.34, a.label, 41, w - 182),
          txt(x + 147, top + step * 0.78, a.value, 83, w - 175),
        );
      });
      break;
    }
    case "fraction": {
      const x = d(430, 540),
        y = d(414, 599),
        rad = d(322, 296);
      const n = f.kind === "ratio" ? (f.rows[0].amount / Math.max(1, f.rows[0].amount + f.rows[1].amount)) * 100 : 0;
      out(
        ring(x, y, rad, n, berry),
        cue("fraction", mid(x, y + 32, Math.round(n * 10) / 10 + "%", 103, rad * 1.01, ink, 0.06, true)),
        tag(x - rad - 48, y - rad, 347, r(0).label + "  " + r(0).value, -6),
        tag(x + 6, y + rad - 71, 411, r(1).label + "  " + r(1).value, 3),
      );
      if (wide)
        out(title(844, 197, 847, 113), inline(881, 407, 731, 166), picture(1298, 431, 294), body(869, 709, 811, 42));
      else out(title(537, 130, 980, 103, "middle"), inline(67, 1052, 797, 141), body(52, 1170, 977, 43));
      break;
    }
    case "hours": {
      out(
        title(51, 142, d(1135, 972)),
        inline(64, 361, d(950, 631), 177),
        picture(d(1190, 733), d(3, 196), d(420, 282)),
      );
      const w = d(124, 145),
        y = d(460, 547);
      for (let i = 0; i < 24; i++) {
        const x = (W - w * (wide ? 12 : 6)) / 2 + (i % (wide ? 12 : 6)) * w,
          yy = y + Math.floor(i / (wide ? 12 : 6)) * d(97, 113);
        group(
          "hour",
          box(x, yy, w - 13, 78, 15, i % 6 === 0 ? gold : ivory, 5),
          mid(x + (w - 13) / 2, yy + 54, String(i).padStart(2, "0"), 52, w - 30, ink, 0.052, true),
        );
      }
      out(body(W * 0.5, d(755, 1154), W - 131, 49, "middle"));
      break;
    }
    default: {
      const alt = motif === "duel" || motif === "rope";
      if (wide) {
        const x = alt ? 1069 : 49;
        out(
          title(x, 142, 651, 102),
          inline(x, 324, 636, 157),
          picture(x + 77, 363, 404, -5),
          body(x, 748, 663, 42),
          chart(alt ? 69 : 769, 116, 899, 614),
        );
      } else {
        out(
          title(51, 160, 977, 116),
          inline(51, 371, 632, 161),
          picture(684, 201, 352, -5),
          chart(53, 502, 966, 489),
          body(55, 1145, 973, 45),
        );
      }
    }
  }
  return close(W, H, parts.join(""), s.title + " · " + f.title);
}
