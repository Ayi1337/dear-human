export function atelier(live = false) {
  const cue = (name: string, svg: string) => (live ? '<g data-cue="' + name + '">' + svg + "</g>" : svg);
  const ink = "#100e12",
    ivory = "#fff9e8",
    gold = "#fff000",
    purple = "#6541ec",
    berry = "#ff648a",
    orange = "#ff9466",
    sky = "#84d4ff",
    mint = "#62dfad";
  const tones = [berry, "#ad8bf9", "#ffd644", sky, mint, orange, "#eb87e9", "#76cbc3", "#f7f2df"];
  const esc = (s: string | number) =>
    String(s).replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
  const units = (s: string | number) =>
    [...String(s)].reduce(
      (a, c) =>
        a +
        (/[ !.,:'i|]/.test(c) ? 0.31 : /[MW%@]/.test(c) ? 0.95 : /[A-Z]/.test(c) ? 0.76 : /[ -~]/.test(c) ? 0.6 : 1),
      0,
    );
  const type = (
    x: number,
    y: number,
    str: string | number,
    size: number,
    space: number,
    align = "start",
    fill = ink,
    weight = 0.04,
    italic = false,
    note = false,
  ) => {
    const px = Math.min(size, space / Math.max(0.4, units(str)));
    const han = /[\u3400-\u9fff]/u.test(String(str));
    const slant = italic && !han;
    const face = note ? "Note" : slant ? "Sprint" : weight >= 0.05 || px >= 80 ? "Strong" : "Text";
    const bold = face === "Note" ? 500 : face === "Sprint" ? 820 : face === "Strong" ? 850 : 710;
    return `<text x="${x}" y="${y}" text-anchor="${align}" font-size="${px}" fill="${fill}" font-family="DH ${face}, DH Round, PingFang SC, Microsoft YaHei, sans-serif" font-weight="${bold}" stroke="none"${slant ? ' font-style="italic"' : ""}>${esc(str)}</text>`;
  };
  const box = (x: number, y: number, w: number, h: number, r = 0, fill = ivory, b = 5, c = ink) =>
    `<rect x="${x}" y="${y}" width="${Math.max(0, w)}" height="${Math.max(0, h)}" rx="${r}" fill="${fill}" stroke="${c}" stroke-width="${b}"/>`;
  const disc = (x: number, y: number, r: number, fill = ivory, b = 5, c = ink) =>
    `<circle cx="${x}" cy="${y}" r="${r}" fill="${fill}" stroke="${c}" stroke-width="${b}"/>`;
  const path = (d: string, fill = "none", b = 5, c = ink) =>
    `<path d="${d}" fill="${fill}" stroke="${c}" stroke-width="${b}"/>`;
  const line = (x: number, y: number, x2: number, y2: number, b = 5, c = ink) =>
    path(`M${x} ${y}L${x2} ${y2}`, "none", b, c);
  const turn = (x: number, y: number, deg: number, part: string) =>
    `<g transform="rotate(${deg} ${x} ${y})">${part}</g>`;
  const at = (x: number, y: number, scale: number, part: string) =>
    `<g transform="translate(${x} ${y}) scale(${scale})">${part}</g>`;
  const swish = (x: number, y: number, w: number, c = gold) =>
    cue(
      "swish",
      path(
        `M${x} ${y} q${w * 0.48} -49 ${w * 0.32} -11 l${-w * 0.075} 19 q${w * 0.61} -51 ${w * 0.48} -18 l${-w * 0.057} 11 q${w * 0.22} -15 ${w * 0.33} -4`,
        "none",
        Math.min(26, w * 0.073),
        c,
      ),
    );
  const spark = (x: number, y: number, r: number, c = gold) =>
    cue("spark", at(x, y, r / 50, path("M0 -52 Q6 -8 43 0 Q7 6 0 52 Q-6 7 -43 0 Q-6 -9 0 -52Z", c, 6)));
  const star = (x: number, y: number, r: number, c = gold) =>
    cue("star", at(x, y, r / 50, path("M0-48 15-17 48-14 24 10 31 44 0 28-31 44-24 10-48-14-15-17Z", c, 5)));
  const rays = (x: number, y: number, r = 1) =>
    cue(
      "rays",
      at(
        x,
        y,
        r,
        path("M0 0 9 -53 32 -47 12 5Z", gold) + path("M23 13 61-20 72-1 30 24Z", gold) + line(34, 38, 67, 39, 6),
      ),
    );
  const seal = (x: number, y: number, r: number, t: string, deg = -11, c = "#d83529") =>
    cue(
      "seal",
      turn(
        x,
        y,
        deg,
        disc(x, y, r, ivory, 8, c) +
          disc(x, y, r - 12, "none", 2, c) +
          star(x, y - r * 0.58, r * 0.12, c) +
          type(x, y + r * 0.155, t, r * 0.58, r * 1.67, "middle", c, 0.052, true) +
          star(x, y + r * 0.56, r * 0.12, c),
      ),
    );
  const label = (x: number, y: number, w: number, h: number, t: string, fill = ink, fg = ivory) =>
    cue(
      "label",
      box(x, y, w, h, h / 2, fill, 0) + type(x + w / 2, y + h * 0.7, t, h * 0.58, w - h * 0.63, "middle", fg, 0.024),
    );
  const close = (w: number, h: number, contents: string, desc: string) =>
    `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 ${w} ${h}" role="img" aria-label="${esc(desc).replaceAll('"', "&quot;")}" stroke="none" stroke-linejoin="round" stroke-linecap="round" fill="${ink}" font-family="DH Text, DH Round, PingFang SC, Microsoft YaHei, sans-serif"><title>${esc(desc)}</title>${contents}</svg>`;
  return {
    ink,
    ivory,
    gold,
    purple,
    berry,
    orange,
    sky,
    mint,
    cue,
    tones,
    esc,
    units,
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
  };
}
