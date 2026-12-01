import { describe, expect, it } from "vitest";
import { runQuery, type Row } from "@dashboard/chart-engine";
import { getTemplateEntry } from "@/content/templates";
import { PROFILES } from "@/lib/verticals/todos";
import { createComposeCaches, type ReportConfig } from "@/lib/server/reports/compose";
import { buildReportFacts } from "@/lib/server/reports/facts";
import { reportPeriods } from "@/lib/server/reports/period";
import { buildVerticalDoc, type VerticalSourceIn } from "./vertical-doc";
import { analyzeAds, analyzeSeo, analyzeSocialDaily, analyzeWeb } from "@/lib/verticals/insights";
import { adCtx, adRows, dailyRows, qctx, sctx, seoRows, wctx, webRows } from "@/lib/verticals/insights/fixtures";
import { composeVerticalReport, isReportVertical, NO_VERTICAL_DATA, type VerticalComposeDeps } from "./vertical-compose";

/** Nguồn giả lập đúng như người dùng tải file mẫu của một mẫu dashboard: cột = nhãn các vai, dòng = dữ liệu mẫu. */
function sampleSource(templateId: string, id = `src-${templateId}`): { src: VerticalSourceIn; rows: Row[] } {
  const t = getTemplateEntry(templateId)!.template;
  return {
    src: { id, name: t.name, columns: t.slots.map((s) => ({ name: s.label, type: s.type })) },
    rows: t.sampleRows.map((r) => Object.fromEntries(t.slots.map((s) => [s.label, r[s.key] ?? null]))),
  };
}

/** Thời điểm ngay sau tháng mới nhất của dữ liệu mẫu, để báo cáo tháng phủ trọn một tháng có dữ liệu. */
function afterData(rows: Row[]): Date {
  const days = rows.flatMap((r) => Object.values(r)).filter((v): v is string => typeof v === "string" && /^\d{4}-\d{2}-\d{2}/.test(v)).sort();
  const last = days.at(-1)!;
  const [y, m] = last.slice(0, 7).split("-").map(Number);
  return new Date(Date.UTC(m === 12 ? y + 1 : y, m === 12 ? 0 : m, 2, 3));
}

const cfg: ReportConfig = { frequency: "monthly", recipient_name: "An", prompt: "", widget_ids: [], include_images: false, link_mode: "view_link" };

function deps(data: { src: VerticalSourceIn; rows: Row[] }[]): VerticalComposeDeps {
  const byId = new Map(data.map((d) => [d.src.id, d.rows]));
  return {
    loadWorkspace: async () => ({ ownerId: "o", updatedAt: null, sources: data.map((d) => d.src) }),
    exec: async (id, spec) => runQuery(byId.get(id) ?? [], spec),
    chat: () => async () => ({ ok: false, status: 503, body: { error: "no ai" } }) as never,
    aiAllowed: async () => false,
    origin: "https://cerno.cloud",
    openUrl: (v) => `https://${v}.cerno.cloud/dashboards`,
  };
}

describe("báo cáo định kỳ theo subdomain", () => {
  for (const p of PROFILES) {
    it(`mẫu ${p.templateId} (${p.vertical}) cho ra KPI có số trên dữ liệu mẫu`, async () => {
      const d = sampleSource(p.templateId);
      const vd = buildVerticalDoc(p.vertical, [d.src]);
      expect(vd?.used.map((u) => u.id)).toEqual([d.src.id]);
      const now = afterData(d.rows);
      const facts = await buildReportFacts({ doc: vd!.doc, periods: reportPeriods("monthly", now), exec: async (_id, spec) => runQuery(d.rows, spec) });
      expect(facts.kpis.length).toBeGreaterThan(0);
      expect(facts.kpis.some((k) => k.value !== null)).toBe(true);
    });
  }

  it("soạn email: link về trang của subdomain, chữ theo phạm vi, không lộ chữ 'dashboard' cố định", async () => {
    const d = sampleSource("youtube-kenh");
    const r = await composeVerticalReport(deps([d]), "ws1", "social", { ...cfg, include_images: true }, { now: afterData(d.rows), caches: createComposeCaches(), unsubscribeUrl: "u" });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.email.html).toContain("https://social.cerno.cloud/dashboards");
    expect(r.email.html).toContain("Mở Cerno");
    expect(r.email.html).not.toContain("Mở dashboard");
    expect(r.meta.linkFallback).toBe(false);
    expect(r.images.length).toBeGreaterThan(0);
  });

  it("nhiều nguồn: gộp, tiêu đề kèm tên nguồn; nguồn không khớp mẫu bị bỏ", async () => {
    const yt = sampleSource("youtube-kenh");
    const so = sampleSource("mang-xa-hoi");
    const junk: VerticalSourceIn = { id: "junk", name: "Linh tinh", columns: [{ name: "A", type: "string" }] };
    const vd = buildVerticalDoc("social", [yt.src, junk, so.src]);
    expect(vd?.used.map((u) => u.id)).toEqual([yt.src.id, so.src.id]);
    const titles = vd!.doc.widgets.map((w) => (w.config.kind === "kpi" || w.config.kind === "chart" ? w.config.title ?? "" : "")).filter(Boolean);
    expect(titles.some((t) => t.endsWith(yt.src.name))).toBe(true);
    expect(titles.some((t) => t.endsWith(so.src.name))).toBe(true);
    // Mọi widget của nguồn thứ hai nằm SAU mọi widget của nguồn đầu theo thứ tự đọc.
    const src = (w: NonNullable<typeof vd>["doc"]["widgets"][number]) => ("sourceId" in w.config ? w.config.sourceId : "");
    const maxFirst = Math.max(...vd!.doc.widgets.filter((w) => src(w) === yt.src.id).map((w) => w.y));
    const minSecond = Math.min(...vd!.doc.widgets.filter((w) => src(w) === so.src.id).map((w) => w.y));
    expect(minSecond).toBeGreaterThan(maxFirst);
  });

  it("không có nguồn khớp: báo rõ thay vì gửi báo cáo rỗng; không cho đọc nguồn ngoài workspace", async () => {
    const r = await composeVerticalReport(deps([]), "ws1", "ad", cfg, { now: new Date(), caches: createComposeCaches(), unsubscribeUrl: "u" });
    expect(r).toEqual({ ok: false, error: NO_VERTICAL_DATA.ad });
    expect(isReportVertical("ecom")).toBe(false);
    expect(isReportVertical(null)).toBe(false);
    expect(isReportVertical("digital")).toBe(true);
  });
});

describe("báo cáo theo subdomain: nhận định về kênh", () => {
  const report = analyzeSocialDaily(sctx(dailyRows()));
  const run = (vertical: "social" | "ad" | "digital", frequency: ReportConfig["frequency"], insightReport?: VerticalComposeDeps["insightReport"]) => {
    const d = sampleSource(vertical === "social" ? "mang-xa-hoi" : vertical === "ad" ? "quang-cao-da-nen-tang" : "website-ga4");
    return composeVerticalReport({ ...deps([d]), insightReport }, "ws1", vertical, { ...cfg, frequency }, { now: afterData(d.rows), caches: createComposeCaches(), unsubscribeUrl: "u" });
  };
  const html = async (p: ReturnType<typeof run>) => {
    const r = await p;
    expect(r.ok).toBe(true);
    return r.ok ? r.email.html : "";
  };

  it("social hằng tuần và hằng tháng có nhận định, link trỏ trang Phân tích kênh của subdomain", async () => {
    for (const f of ["weekly", "monthly"] as const) {
      const h = await html(run("social", f, async () => report));
      expect(h, f).toContain("Nhận định về kênh");
      expect(h).toContain("https://social.cerno.cloud/insights");
    }
  });
  it("hằng ngày không có nhận định (nội dung đổi chậm, gửi hằng ngày chỉ lặp lại)", async () => {
    expect(await html(run("social", "daily", async () => report))).not.toContain("Nhận định về kênh");
  });
  it("ad có khối Nhận định về chi tiêu quảng cáo (hằng tuần/tháng), link trỏ trang Phân tích của ad, không dùng chữ của social", async () => {
    const adReport = analyzeAds(adCtx(adRows()));
    for (const f of ["weekly", "monthly"] as const) {
      const h = await html(run("ad", f, async () => adReport));
      expect(h, f).toContain("Nhận định về chi tiêu quảng cáo");
      expect(h).toContain("Ad spend insights");
      expect(h).toContain("chi quảng cáo chưa mang lại kết quả");
      expect(h).toContain("https://ad.cerno.cloud/insights");
      expect(h).not.toContain("Nhận định về kênh");
    }
    expect(await html(run("ad", "daily", async () => adReport))).not.toContain("Nhận định về chi tiêu quảng cáo");
  });
  it("digital có khối Nhận định về website và SEO với báo cáo GA4 và Search Console", async () => {
    const h = await html(run("digital", "weekly", async () => analyzeSeo(qctx(seoRows()))));
    expect(h).toContain("Nhận định về website và SEO");
    expect(h).toContain("Website and SEO insights");
    expect(h).toContain("https://digital.cerno.cloud/insights");
    const w = await html(run("digital", "weekly", async () => analyzeWeb(wctx(webRows()))));
    expect(w).toContain("Nhận định về website và SEO");
  });
  it("hàm phân tích nhận đúng subdomain để chọn hồ sơ", async () => {
    const seen: string[] = [];
    await html(run("ad", "weekly", async (_s, _w, _c, v) => { seen.push(v); return null; }));
    await html(run("digital", "weekly", async (_s, _w, _c, v) => { seen.push(v); return null; }));
    expect(seen).toEqual(["ad", "digital"]);
  });
  it("lỗi hoặc không có nhận định thì báo cáo vẫn gửi bình thường, chỉ thiếu khối", async () => {
    expect(await html(run("social", "weekly", async () => { throw new Error("hỏng"); }))).not.toContain("Nhận định về kênh");
    expect(await html(run("social", "weekly", async () => null))).not.toContain("Nhận định về kênh");
    expect(await html(run("social", "weekly"))).not.toContain("Nhận định về kênh");
  });
});
