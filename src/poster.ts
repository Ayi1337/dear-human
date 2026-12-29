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
  standalone = false,
  live = false,
) {
  const story = report.stories[index - 1],
    cover = index === 0,
    bill = report.receipt && index === report.stories.length + 1;
  const { ink, gold, box, type, line, path, swish, star, seal, turn, close } = atelier();
  const w = 1080,
    h = 1440;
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
    layers.push(embed(spread(story, report.year, images[art], false, 0, live), 0, 104, 1080, 1280));
  } else if (bill && report.receipt) {
    layers.push(embed(ticket(report.receipt, report.year), 96, 107, 884, 910), img(287, 969, 505));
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
      type(47, 433, story.value.toLocaleString("en-US", { maximumFractionDigits: 3 }) + " " + story.unit, 182, 972),
      img(129, 702, 820),
    );
    page.body.split("\n").forEach((s, i) => layers.push(type(48, 551 + i * 63, s, 46, 979)));
  }
  if (!standalone) layers.push(type(1029, 1400, String(index + 1).padStart(2, "0"), 30, 58, "end", ink, 0.052, true));
  return close(w, h, layers.join(""), bill ? "年度小票" : page.title).replace(
    "<svg ",
    `<svg width="${w}" height="${h}" `,
  );
}
