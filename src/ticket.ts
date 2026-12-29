import type { Receipt } from "./types.js";

export function ticket(r: Receipt, year: number) {
  const ink = "#100e12",
    red = "#db311c";
  const group = (n: number, digits = 0) =>
    n.toLocaleString("en-US", { minimumFractionDigits: digits, maximumFractionDigits: digits });
  const safe = (v: string) => v.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
  const text = (x: number, y: number, s: string, sz: number, anchor = "start", bold = 0.85, fill = ink) =>
    `<text x="${x}" y="${y}" text-anchor="${anchor}" font-size="${sz}" stroke="none" fill="${fill}" font-family="DH ${bold >= 1 ? "Strong" : "Text"}, DH Round, PingFang SC, sans-serif" font-weight="${bold >= 1 ? 850 : 710}">${safe(s)}</text>`;
  const rule = (y: number) =>
    `<path d="M53 ${y}H607" fill="none" stroke="${ink}" stroke-width="3" stroke-dasharray="10 8"/>`;
  const teeth = "l13 -11 13 11".repeat(24);
  const outline = "M15 27" + teeth + "V648" + "l-13 11 -13 -11".repeat(24) + "Z";
  const amount = r.hiddenCost
    ? "财务保密"
    : r.paid
      ? r.paid.currency + " " + group(r.paid.cents / 100, r.paid.currency === "JPY" ? 0 : 2)
      : r.estimatedCents == null
        ? "未记录"
        : r.estimatedCents === 0
          ? "不足 0.01 美元"
          : "US$ " + group(r.estimatedCents / 100, 2);
  const row = (y: number, label: string, val: string) => {
    const size = Math.min(38, 595 / Math.max(1, val.length));
    return text(56, y, label, 31, "start", 0.35) + text(601, y, val, size, "end", 1);
  };
  const heading =
    r.tokens >= 1e8
      ? group(r.tokens / 1e8, 2) + " 亿"
      : r.tokens >= 1e4
        ? group(r.tokens / 1e4, 2) + " 万"
        : group(r.tokens);
  const big = Math.min(91, 580 / (heading.length * 0.55 + 3.6));
  const barcode = Array.from(
    { length: 76 },
    (_, i) => `<rect x="${62 + i * 7}" y="580" width="${((i * i + year + 2 * i) % 5) + 1}" height="39"/>`,
  ).join("");
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 660 680" role="img" aria-label="年度小票">
    <g stroke="none" stroke-linejoin="round" fill="${ink}">
    <path d="${outline}" transform="translate(7,10)" stroke="${ink}" stroke-width="4"/>
    <path d="${outline}" fill="#fffbee" stroke="${ink}" stroke-width="5"/>
    ${text(54, 113, String(year) + " 年度小票", 51, "start", 1.8)}
    <g transform="translate(520,91) rotate(-9)">
      <rect x="-84" y="-32" width="168" height="64" rx="12" fill="none" stroke="${red}" stroke-width="4"/>
      ${text(0, 12, "年度结账", 33, "middle", 1, red)}
    </g>
    ${rule(152)}
    <path d="M68 249Q342 223 582 246L600 268Q358 252 58 274Z" fill="#ffed00"/>
    ${text(326, 248, heading + " Token", big, "middle", 2.15)}
    ${row(332, "活跃天数", group(r.days) + " 天")}
    ${row(392, r.ledger === "native" || r.ledger === "combined" ? "用量记录" : "请求次数", group(r.records) + (r.ledger === "native" || r.ledger === "combined" ? " 条" : " 次"))}
    ${row(452, "最常用模型", r.top?.name.replace(/^gpt-/, "GPT-").replace(/-(astra|sol|terra|luna)$/i, (_, t: string) => " " + t[0].toUpperCase() + t.slice(1)) ?? "未显示")}
    ${rule(486)}
    ${row(546, r.paid ? "全年实付" : r.estimatedCents != null ? "用量估价" : "费用", amount)}
    ${barcode}
    </g></svg>`;
}
