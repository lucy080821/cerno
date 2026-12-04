import type { ReportBody } from "@/lib/server/reports/write-report";
import type { ReportFacts } from "@/lib/server/reports/facts";
import { factRows, seriesRows, type AlertEmailInput } from "@/lib/server/mail/alert-email";
import { toEn } from "@/lib/server/mail/bilingual";
import { REPORT_L, formatVnTime, labelOf, reportGrowthOf, reportNm } from "@/lib/server/mail/report-email";
import { clip } from "./api";

/**
 * Nội dung tin nhắn Telegram (thuần, chữ thuần, tiếng Việt). Ngắn hơn email: không ảnh, không bảng; link đứng riêng một dòng
 * để Telegram tự biến thành link bấm được. Mọi chữ do người dùng/dữ liệu/AI tạo ra chỉ là chữ thuần (không parse_mode) nên không
 * thể chèn định dạng; xuống dòng và ký tự điều khiển trong tên do người dùng đặt bị bỏ để không giả được dòng khác.
 */

const one = (s: string, n: number) => s.replace(/[\u0000-\u001f\u007f]+/g, " ").replace(/\s+/g, " ").trim().slice(0, n);

const ICON = { fire: "🔴", remind: "🟠", recover: "🟢", error: "⚪" } as const;
const TAG = {
  vi: { fire: "CẢNH BÁO", remind: "NHẮC LẠI", recover: "ĐÃ BÌNH THƯỜNG", error: "LỖI CẢNH BÁO" },
  en: { fire: "ALERT", remind: "REMINDER", recover: "BACK TO NORMAL", error: "ALERT ERROR" },
} as const;
const HEADLINE = {
  vi: { fire: "Điều kiện cảnh báo đã xảy ra", remind: "Vẫn đang vi phạm điều kiện", recover: "Chỉ số đã trở lại bình thường", error: "Luật không chạy được" },
  en: { fire: "The alert condition has occurred", remind: "The condition is still being violated", recover: "The metric is back to normal", error: "The rule could not run" },
} as const;
const CH = {
  vi: { groups: (g: string) => `Các ${g} vi phạm`, more: (n: number) => `và ${n} nhóm khác`, insight: "Nhận định", recent: "Các kỳ gần nhất", current: "hiện tại", checked: (t: string) => `Kiểm tra lúc ${t} (giờ Việt Nam).` },
  en: { groups: (g: string) => `Groups in violation (${g})`, more: (n: number) => `and ${n} more groups`, insight: "Insight", recent: "Recent periods", current: "current", checked: (t: string) => `Checked at ${t} (Vietnam time).` },
} as const;

/** Phần nội dung của MỘT ngôn ngữ trong tin cảnh báo. */
function alertBlock(i: AlertEmailInput, lang: "vi" | "en"): string[] {
  const c = CH[lang];
  const out: string[] = [`${HEADLINE[lang][i.kind]}.`];
  const sentence = one(lang === "en" ? i.en?.sentence ?? toEn(i.sentence) : i.sentence, 300);
  if (sentence) out.push(`${sentence}.`);
  const err = lang === "en" ? i.en?.errorText ?? (i.errorText ? toEn(i.errorText) : undefined) : i.errorText;
  if (i.kind === "error" && err) out.push("", one(err, 300));
  const rows = factRows(i, lang);
  if (rows.length) out.push("", ...rows.map(([k, v]) => `• ${one(k, 80)}: ${one(v, 80)}`));
  const sr = i.kind === "error" ? null : seriesRows(i, lang, 6);
  if (sr) {
    out.push("", `${c.recent}:`, ...sr.rows.map((r) => `• ${one(r.label, 40)}${r.current ? ` (${c.current})` : ""}: ${r.value} (${r.change})`));
    if (sr.stats) out.push(sr.stats);
  }
  if (i.groups?.items.length) {
    out.push("", `${c.groups(one(i.groups.groupBy, 40))}:`, ...i.groups.items.slice(0, 10).map((g) => `• ${one(g.name, 60)}: ${one(g.detail, 30)}`));
    const more = i.groups.more + Math.max(0, i.groups.items.length - 10);
    if (more > 0) out.push(`• ${c.more(more)}`);
  }
  const ex = lang === "en" ? i.en?.explain : i.explain;
  if (ex) out.push("", `${c.insight}: ${one(ex, 400)}`);
  if (i.detail?.checkedAt) out.push("", c.checked(one(i.detail.checkedAt, 30)));
  return out;
}

/** Tin Telegram cảnh báo, SONG NGỮ (tiếng Việt trên, tiếng Anh dưới) như email. */
export function buildAlertChatText(i: AlertEmailInput): string {
  const rule = one(i.ruleName, 100) || "Cảnh báo";
  const out: string[] = [
    `${ICON[i.kind]} ${TAG.vi[i.kind]} · ${TAG.en[i.kind]}: ${rule}`, one(i.dashboardName, 80), "",
    ...alertBlock(i, "vi"), "", "━━━━━━━━━━", "🇬🇧 ENGLISH VERSION", "", ...alertBlock(i, "en"),
    "", `Mở dashboard · Open dashboard: ${i.dashboardUrl}`,
  ];
  if (i.snoozeUrl) out.push(`Tạm hoãn 24 giờ · Snooze 24 hours: ${i.snoozeUrl}`);
  if (i.muteUrl) out.push(`Tắt cảnh báo này · Turn off this alert: ${i.muteUrl}`);
  out.push("Gõ /stop để ngừng nhận tin qua Telegram · Send /stop to stop receiving Telegram messages.");
  return clip(out.join("\n"));
}

const ARROW = { up: "▲", down: "▼", flat: "▬" } as const;

export interface ReportChatInput {
  dashboardName: string;
  recipientName: string;
  facts: ReportFacts;
  body: ReportBody | null;
  dashboardUrl: string;
  unsubscribeUrl: string;
}

/** Mức rút gọn của tin báo cáo: số chỉ số, số ý mỗi mục, độ dài tóm tắt. Tin song ngữ nên thử mức đầy đủ trước rồi rút dần cho vừa giới hạn. */
const REPORT_LEVELS = [
  { kpis: 8, items: 3, summary: 700, text: 300 },
  { kpis: 6, items: 2, summary: 450, text: 200 },
  { kpis: 5, items: 1, summary: 300, text: 140 },
  { kpis: 4, items: 0, summary: 200, text: 100 },
] as const;
const REPORT_LIMIT = 3_700;

function reportBlock(i: ReportChatInput, lang: "vi" | "en", lv: (typeof REPORT_LEVELS)[number]): string[] {
  const f = i.facts;
  const t = REPORT_L[lang];
  const overview = f.mode === "overview";
  const name = one(i.recipientName, 80);
  const text = lang === "en" ? i.body?.en ?? null : i.body ?? null;
  const out: string[] = [t.greeting(name)];
  if (text?.executiveSummary) out.push("", one(text.executiveSummary, lv.summary));
  if (f.kpis.length) {
    out.push("", `${t.keyMetrics}:`);
    for (const k of f.kpis.slice(0, lv.kpis)) {
      const g = reportGrowthOf(k, lang);
      const change = !overview && g ? ` (${k.dir ? ARROW[k.dir] + " " : ""}${one(g, 30)})` : "";
      out.push(`• ${one(reportNm(k.title, lang), 60)}: ${k.value ? k.value.text : "—"}${change}`);
    }
  }
  if (overview && f.tops?.length) {
    const top = f.tops[0]!;
    out.push("", `${t.tops} (${one(reportNm(top.chart, lang), 60)}):`, ...top.items.slice(0, 3).map((x) => `• ${one(x.name, 60)}: ${x.value.text}`));
  } else if (f.movers.length) {
    const m = f.movers[0]!;
    const chart = one(reportNm(m.chart, lang), 60);
    if (m.up[0]) out.push("", `${t.up} (${chart}): ${one(m.up[0].name, 60)} (+${m.up[0].delta.text})`);
    if (m.down[0]) out.push(`${t.down}: ${one(m.down[0].name, 60)} (${m.down[0].delta.text})`);
  }
  if (lv.items > 0 && text) {
    if (text.highlights.length) out.push("", `${t.highlights}:`, ...text.highlights.slice(0, lv.items).map((h) => `✓ ${one(h, lv.text)}`));
    if (text.concerns.length) out.push("", `${t.concerns}:`, ...text.concerns.slice(0, lv.items).map((h) => `! ${one(h, lv.text)}`));
    if (text.actions.length) out.push("", `${t.actions}:`, ...text.actions.slice(0, lv.items).map((h, n) => `${n + 1}. ${one(h, lv.text)}`));
  }
  return out;
}

/** Tin Telegram báo cáo định kỳ, SONG NGỮ (tiếng Việt trên, tiếng Anh dưới) như email. */
export function buildReportChatText(i: ReportChatInput): string {
  const f = i.facts;
  const overview = f.mode === "overview";
  const periodVi = overview ? one(f.period.label, 60) : `${one(f.period.label, 60)} so với ${one(f.prevPeriod.label, 60)}`;
  const periodEn = overview ? one(labelOf(f.period, "en"), 60) : `${one(labelOf(f.period, "en"), 60)} vs. ${one(labelOf(f.prevPeriod, "en"), 60)}`;
  const upd = formatVnTime(f.updatedAt);
  const build = (lv: (typeof REPORT_LEVELS)[number]) =>
    [
      `📊 Báo cáo · Report: ${one(i.dashboardName, 80)}`, periodVi, "",
      ...reportBlock(i, "vi", lv),
      "", "━━━━━━━━━━", "🇬🇧 ENGLISH VERSION", periodEn, "",
      ...reportBlock(i, "en", lv),
      "", `Mở dashboard · Open dashboard: ${i.dashboardUrl}`,
      ...(upd ? [`Số liệu cập nhật lúc ${upd} (giờ Việt Nam) · Data updated at ${upd} (Vietnam time).`] : []),
      `Huỷ nhận báo cáo này · Unsubscribe: ${i.unsubscribeUrl}`,
      "Gõ /stop để ngừng nhận tin qua Telegram · Send /stop to stop receiving Telegram messages.",
    ].join("\n");
  for (const lv of REPORT_LEVELS) {
    const text = build(lv);
    if (text.length <= REPORT_LIMIT) return text;
  }
  return clip(build(REPORT_LEVELS[REPORT_LEVELS.length - 1]!));
}
