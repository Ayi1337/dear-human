import { atelier } from "./ink.js";
import { figureSvg } from "./figure.js";
import type { Figure } from "./types.js";
import type { booklet } from "./yearbook/summary.js";

type Year = ReturnType<typeof booklet>;
type Calendar = {
  title: string;
  months: { month: number; label: string; share: number; mix: number[] }[];
  legend: string[];
};

export function calendarData(view: Year, metric: "records" | "tokens" | "count" = "records", audit = false): Calendar {
  const base = !audit && view.base?.records ? view.base : view.general;
  const name = (n: string | null) =>
    !n
      ? "无标签"
      : n.startsWith("private-")
        ? "未公开"
        : n === "codex-auto-review"
          ? "自动审核"
          : n
              .replace(/^gpt-/, "GPT-")
              .replace(/-(astra|terra|luna|sol)$/i, (_, s: string) => " " + s[0].toUpperCase() + s.slice(1));
  const source =
    metric === "count"
      ? view.turnMonths.map((m) => ({
          month: m.month,
          mix: m.mix.filter((r) => r.name).map((r) => ({ name: r.name, n: r.count })),
        }))
      : base.months.map((m) => ({ month: m.month, mix: m.mix.map((r) => ({ name: r.name, n: r[metric] })) }));
  const sorted = source.map((m) => ({ ...m, mix: m.mix.sort((a, b) => b.n - a.n) })).filter((m) => m.mix.length);
  const leaders = [
    ...new Set(sorted.map((m) => m.mix.find((r) => r.name)?.name).filter((n): n is string => !!n)),
  ].slice(0, 8);
  const months = sorted.map((m) => {
    const all = m.mix.reduce((s, r) => s + r.n, 0),
      top = m.mix.find((r) => r.name);
    const mix = leaders.map((n) => (m.mix.find((r) => r.name === n)?.n ?? 0) / all);
    mix.push(Math.max(0, 1 - mix.reduce((a, b) => a + b, 0)));
    return { month: m.month, label: name(top?.name ?? null), share: top ? top.n / all : 0, mix };
  });
  const title = metric === "count" ? "Codex 对话轮数" : metric === "tokens" ? "Token 用量" : "请求次数";
  return { months, legend: [...leaders.map(name), "其余"], title };
}

export function calendarPoster(data: Calendar, year: number, art: string) {
  const { ink, box, path, type, swish, line, label, close } = atelier();
  const f: Figure = {
    title: "各月冠军与份额",
    kind: "race",
    rows: data.months.map((m) => ({ label: m.month + " 月", value: m.label, amount: Math.round(m.share * 1000) / 10 })),
    legend: data.legend,
    bands: data.months.map((m) => m.mix),
  };
  const extras = data.months.length < 6;
  const height = extras ? 625 : 962;
  const hero = figureSvg(f, year, 978, height).replace(
    "<svg ",
    `<svg x="52" y="${extras ? 515 : 414}" width="978" height="${height}" `,
  );
  const parts = [
    box(0, 0, 1080, 1440, 0, "#b7f7dc", 0),
    box(48, 33, 51, 33, 5, "none", 5),
    path("M50 35l24 18 24-18", "none", 4),
    type(116, 66, "Dear Human", 43, 294, "start", ink, 0.047, true),
    line(395, 50, 710, 50, 4),
    type(1033, 66, year + "  AI 年报", 42, 302, "end", ink, 0.054, true),
    swish(49, 262, 708),
    type(42, 238, "年度模型月历", 121, 716, "start", ink, 0.065),
    label(51, 307, 342, 69, data.title),
    type(439, 353, data.months.length + " 个月", 37, 242),
    `<image x="${extras ? 685 : 773}" y="${extras ? 114 : 136}" width="${extras ? 366 : 278}" height="${extras ? 293 : 222}" xlink:href="${art}"/>`,
    hero,
  ];
  return close(1080, 1440, parts.join(""), "年度模型月历").replace("<svg ", '<svg width="1080" height="1440" ');
}
