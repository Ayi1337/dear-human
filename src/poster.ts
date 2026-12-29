import type { Report } from "./types.js";
import { ticket } from "./ticket.js";
import { atelier } from "./ink.js";
import { spread, paperColor } from "./spread.js";

export function front(report: Report) {
  const r = report.receipt;
  const body = r
    ? r.records.toLocaleString("en-US") +
      (r.ledger === "native" || r.ledger === "combined" ? " 条记录，" : " 次请求，") +
      report.stories.length +
      " 个故事。\n键盘和风扇都能作证。"
    : "人类开口，AI 动手。\n这台电脑全记下了。";
  return { title: "这台电脑的 AI 年报", body };
}
export function poster(
  report: Report,
  index: number,
  images: Record<string, string>,
  colors: Record<string, string>,
  wide = false,
  standalone = false,
  live = false,
) {
  const story = report.stories[index - 1],
    cover = index === 0,
    bill = report.receipt && index === report.stories.length + 1;
  const { ink, gold, box, type, line, path, swish, star, seal, turn, close } = atelier();
  const w = wide ? 1200 : 1080,
    h = wide ? 630 : 1440;
  const art = story?.art ?? (cover ? "letter" : bill ? "paper" : "honor");
  const page = cover ? front(report) : (story ?? { title: "年度称号", body: report.persona.tagline });
  const bg = story ? paperColor(story, colors) : colors[bill ? "receipt" : art];
  const img = (x: number, y: number, width: number, deg = 0) =>
    turn(
      x + width / 2,
      y + width * 0.4,
      deg,
      `<image x="${x}" y="${y}" width="${width}" height="${width * 0.8}" xlink:href="${images[art]}"/>`,
    );
  const embed = (svg: string, x: number, y: number, width: number, height: number) =>
    svg.replace("<svg ", `<svg x="${x}" y="${y}" width="${width}" height="${height}" `);
  const header =
    box(49, 33, 51, 33, 5, "none", 5) +
    path("M50 35l24.5 18 24-18", "none", 4) +
    type(116, 66, "Dear Human", 43, 294, "start", ink, 0.047, true) +
    line(394, 50, w - 365, 50, 4.5) +
    type(w - 48, 66, report.year + "  AI 年报", 42, 302, "end", ink, 0.051, true);
  const layers = [box(0, 0, w, h, 0, bg, 0), header];
  if (story?.figure) {
    const svg = spread(story, report.year, images[art], wide, 0, live);
    layers.push(wide ? embed(svg, 32, 83, 1136, 536) : embed(svg, 0, 104, 1080, 1280));
  } else if (bill && report.receipt) {
    const svg = ticket(report.receipt, report.year);
    layers.push(
      wide ? embed(svg, 44, 94, 495, 510) : embed(svg, 96, 107, 884, 910),
      wide ? img(584, 104, 585) : img(287, 969, 505),
    );
  } else if (wide) {
    layers.push(
      type(47, 211, page.title, 81, 583),
      img(649, 119, 535),
      swish(54, 383, 500),
      type(49, 356, cover ? report.year : story ? story.value + " " + story.unit : report.persona.name, 117, 573),
    );
    page.body.split("\n").forEach((l, i) => layers.push(type(53, 482 + i * 53, l, 38, 586)));
  } else if (cover) {
    layers.push(
      type(51, 280, "这台电脑的", 156, 957, "start", ink, 0.078),
      swish(64, 553, 814),
      type(44, 510, "AI 年报", 224, 948, "start", ink, 0.08, true),
      img(122, 580, 833, -3),
      seal(888, 697, 122, String(report.year), 9),
      star(128, 782, 48),
    );
    page.body.split("\n").forEach((s, i) => layers.push(type(540, 1289 + i * 69, s, 52, 943, "middle", ink, 0.037)));
  } else if (!story) {
    layers.push(
      type(540, 225, "年 度 称 号", 74, 938, "middle", ink, 0.064),
      star(226, 193, 49),
      star(857, 193, 49),
      swish(94, 1106, 872, gold),
      img(126, 262, 828),
      type(540, 1077, report.persona.name, 167, 936, "middle", ink, 0.07),
    );
    page.body.split("\n").forEach((s, i) => layers.push(type(540, 1241 + i * 80, s, 52, 960, "middle")));
  } else {
    layers.push(
      type(44, 232, story.title, 112, 977),
      swish(49, 457, 810),
      type(47, 433, story.value + " " + story.unit, 182, 972),
      img(129, 702, 820),
    );
    page.body.split("\n").forEach((s, i) => layers.push(type(48, 551 + i * 63, s, 46, 979)));
  }
  if (!wide && !standalone)
    layers.push(type(1029, 1400, String(index + 1).padStart(2, "0"), 30, 58, "end", ink, 0.052, true));
  return close(w, h, layers.join(""), bill ? "年度小票" : page.title).replace(
    "<svg ",
    `<svg width="${w}" height="${h}" `,
  );
}
