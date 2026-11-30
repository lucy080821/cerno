import { describe, expect, it } from "vitest";
import type { Row } from "@dashboard/chart-engine";
import { QUANG_CAO_DA_NEN_TANG } from "@/content/templates/quang-cao-da-nen-tang";
import { bestProfile, computeSourceTodos, connectDataTodo, mergeTodos, PROFILES, STALE_DAYS, type RoleMap, type VTodo } from "./index";
import { addDays } from "./helpers";
import { ActionInput } from "@/lib/profit/actions";
import { getTemplateEntry } from "@/content/templates";
import { verticalTodoText } from "@/components/vertical/todo-text";

const TODAY = "2026-11-30";
const profile = (id: string) => PROFILES.find((p) => p.id === id)!;
const ident = (keys: string[]): RoleMap => Object.fromEntries(keys.map((k) => [k, k]));
/** 28 ngày kết thúc ở `end`: mỗi ngày một dòng cho mỗi khoá, giá trị do `f(dayIndex, key)` quyết định (0 = ngày cũ nhất). */
const days = (end: string, n: number, f: (i: number, d: string) => Row[]): Row[] => Array.from({ length: n }, (_, i) => f(i, addDays(end, -(n - 1 - i)))).flat();
const kinds = (t: VTodo[]) => t.map((x) => x.kind);

describe("nhận diện hồ sơ theo cột", () => {
  it("tự khớp cột của báo cáo quảng cáo thật (tên tiếng Việt và tiếng Anh)", () => {
    const m = bestProfile("ad", [
      { name: "Ngày báo cáo", type: "date" }, { name: "Tên chiến dịch", type: "string" }, { name: "Số tiền đã chi tiêu", type: "number" }, { name: "Lượt nhấp", type: "number" },
    ]);
    expect(m?.profile.id).toBe("ad");
    expect(m?.map.chi_phi).toBe("Số tiền đã chi tiêu");
  });
  it("thiếu vai bắt buộc (không có chiến dịch) thì không nhận", () => {
    expect(bestProfile("ad", [{ name: "Day", type: "date" }, { name: "Amount spent", type: "number" }])).toBeNull();
  });
  it("cột của YouTube không bị nhận nhầm là hồ sơ của vertical khác", () => {
    expect(bestProfile("ad", [{ name: "Tiêu đề video", type: "string" }, { name: "Ngày đăng", type: "date" }, { name: "Lượt xem", type: "number" }])).toBeNull();
  });
  it("mẫu quảng cáo dùng đúng khoá vai mà bộ phát hiện đọc", () => {
    const keys = QUANG_CAO_DA_NEN_TANG.slots.map((s) => s.key);
    for (const k of ["ngay", "chien_dich", "chi_phi", "chuyen_doi", "doanh_thu_qc", "hien_thi", "nhap_chuot", "nen_tang"]) expect(keys).toContain(k);
  });
});

describe("dữ liệu cũ", () => {
  it("báo cáo cũ hơn 7 ngày chỉ nhắc tải báo cáo mới", () => {
    const rows = days(addDays(TODAY, -(STALE_DAYS + 3)), 14, (i, d) => [{ ngay: d, chien_dich: "A", chi_phi: 1_000_000, chuyen_doi: 0 }]);
    const t = computeSourceTodos(profile("ad"), rows, ident(["ngay", "chien_dich", "chi_phi", "chuyen_doi"]), TODAY);
    expect(kinds(t)).toEqual(["stale_data"]);
    expect(t[0].priority).toBe("data");
    expect(t[0].params.days).toBe(STALE_DAYS + 3);
  });
  it("không có ngày hợp lệ thì không có việc", () => {
    expect(computeSourceTodos(profile("ad"), [{ ngay: "abc", chien_dich: "A", chi_phi: 5 }], ident(["ngay", "chien_dich", "chi_phi"]), TODAY)).toEqual([]);
  });
});

describe("quảng cáo", () => {
  const map = ident(["ngay", "nen_tang", "chien_dich", "chi_phi", "hien_thi", "nhap_chuot", "chuyen_doi", "doanh_thu_qc"]);
  const end = addDays(TODAY, -1);
  const rows = days(end, 28, (i, d) => [
    // Chiến dịch tốt: ROAS 3, đều.
    { ngay: d, nen_tang: "Meta", chien_dich: "Tốt", chi_phi: 500_000, hien_thi: 50_000, nhap_chuot: 1_000, chuyen_doi: 10, doanh_thu_qc: 1_500_000 },
    // Chi mà không ra đơn.
    { ngay: d, nen_tang: "TikTok", chien_dich: "Không đơn", chi_phi: 300_000, hien_thi: 40_000, nhap_chuot: 800, chuyen_doi: 0, doanh_thu_qc: 0 },
    // Lỗ: thu ít hơn chi.
    { ngay: d, nen_tang: "Google", chien_dich: "Lỗ", chi_phi: 400_000, hien_thi: 30_000, nhap_chuot: 600, chuyen_doi: 4, doanh_thu_qc: 200_000 },
    // CPA tăng gấp đôi ở tuần cuối.
    { ngay: d, nen_tang: "Meta", chien_dich: "CPA tăng", chi_phi: i >= 21 ? 600_000 : 300_000, hien_thi: 40_000, nhap_chuot: 900, chuyen_doi: 6, doanh_thu_qc: 3_000_000 },
    // CTR thấp.
    { ngay: d, nen_tang: "Meta", chien_dich: "CTR thấp", chi_phi: 250_000, hien_thi: 100_000, nhap_chuot: 150, chuyen_doi: 5, doanh_thu_qc: 2_000_000 },
    // Chi tiêu quá nhỏ: không đáng nhắc dù không có kết quả.
    { ngay: d, nen_tang: "Shopee", chien_dich: "Nhỏ", chi_phi: 1_000, hien_thi: 100, nhap_chuot: 1, chuyen_doi: 0, doanh_thu_qc: 0 },
  ]);
  const t = computeSourceTodos(profile("ad"), rows, map, TODAY);
  const by = (k: string) => t.filter((x) => x.kind === k).map((x) => x.subject);

  it("chiến dịch chi nhiều mà không có chuyển đổi là việc ưu tiên", () => {
    expect(by("ad_no_result")).toEqual(["Không đơn (TikTok)"]);
    expect(t.find((x) => x.kind === "ad_no_result")!.priority).toBe("high");
    expect(t.find((x) => x.kind === "ad_no_result")!.params.spend).toBe(300_000 * 14);
  });
  it("ROAS dưới 1 là lỗ, kèm số chi và số thu", () => {
    const x = t.find((y) => y.kind === "ad_roas_low")!;
    expect(x.subject).toBe("Lỗ (Google)");
    expect(x.params.spend).toBe(400_000 * 14);
    expect(x.params.revenue).toBe(200_000 * 14);
    expect(x.params.roas as number).toBeCloseTo(0.5, 9);
  });
  it("CPA tăng ≥ 30% so với tuần trước", () => {
    const x = t.find((y) => y.kind === "ad_cpa_up")!;
    expect(x.subject).toBe("CPA tăng (Meta)");
    expect(x.params.cpa as number).toBeCloseTo(100_000, 6);
    expect(x.params.prevCpa as number).toBeCloseTo(50_000, 6);
  });
  it("CTR dưới 0,5% khi hiển thị nhiều", () => {
    expect(by("ad_ctr_low")).toEqual(["CTR thấp (Meta)"]);
  });
  it("chiến dịch tốt và chiến dịch chi quá ít không bị nhắc", () => {
    const subjects = t.map((x) => x.subject);
    expect(subjects).not.toContain("Tốt (Meta)");
    expect(subjects).not.toContain("Nhỏ (Shopee)");
  });
  it("mỗi chiến dịch chỉ bị nhắc một loại (không có chuyển đổi thì không nhắc thêm ROAS)", () => {
    expect(by("ad_roas_low")).not.toContain("Không đơn (TikTok)");
  });
  it("việc ưu tiên cao đứng trước", () => {
    const first = t.findIndex((x) => x.priority === "medium");
    expect(t.slice(0, first).every((x) => x.priority === "high" || x.priority === "data")).toBe(true);
  });
  it("thiếu cột doanh thu và chuyển đổi thì nhắc bổ sung dữ liệu thay vì bịa ROAS", () => {
    const partial = days(end, 14, (_, d) => [{ ngay: d, chien_dich: "A", chi_phi: 1_000_000 }]);
    const r = computeSourceTodos(profile("ad"), partial, ident(["ngay", "chien_dich", "chi_phi"]), TODAY);
    expect(kinds(r)).toEqual(["missing_columns"]);
    expect(r[0].params.columns).toContain("Doanh thu từ quảng cáo");
    expect(r[0].priority).toBe("data");
  });
  it("mã việc ổn định giữa các lần tính (để nhớ việc đã xong)", () => {
    expect(computeSourceTodos(profile("ad"), rows, map, TODAY).map((x) => x.id)).toEqual(t.map((x) => x.id));
    expect(new Set(t.map((x) => x.id)).size).toBe(t.length);
  });
});

describe("mạng xã hội", () => {
  const map = ident(["ngay", "nen_tang", "nguoi_theo_doi_moi", "tiep_can", "tuong_tac", "bai_viet"]);
  const end = addDays(TODAY, -1);
  const rows = days(end, 14, (i, d) => {
    const late = i >= 7;
    return [
      { ngay: d, nen_tang: "Facebook", nguoi_theo_doi_moi: 10, tiep_can: late ? 400 : 1_000, tuong_tac: late ? 20 : 50, bai_viet: late ? 0 : 1 },
      { ngay: d, nen_tang: "TikTok", nguoi_theo_doi_moi: late ? -5 : 20, tiep_can: 2_000, tuong_tac: late ? 40 : 100, bai_viet: 1 },
      { ngay: d, nen_tang: "Instagram", nguoi_theo_doi_moi: 5, tiep_can: 1_500, tuong_tac: 75, bai_viet: 1 },
    ];
  });
  const t = computeSourceTodos(profile("social"), rows, map, TODAY);
  it("phát hiện mất người theo dõi, tiếp cận giảm, tương tác giảm và không đăng bài đúng nền tảng", () => {
    const at = (k: string) => t.filter((x) => x.kind === k).map((x) => x.subject);
    expect(at("so_followers_loss")).toEqual(["TikTok"]);
    expect(at("so_reach_drop")).toEqual(["Facebook"]);
    expect(at("so_no_posts")).toEqual(["Facebook"]);
    // Tương tác trên tiếp cận: TikTok tụt từ 5% xuống 2%; Facebook giữ nguyên 5%.
    expect(at("so_engagement_drop")).toEqual(["TikTok"]);
  });
  it("nền tảng ổn định không bị nhắc", () => {
    expect(t.map((x) => x.subject)).not.toContain("Instagram");
  });
});

describe("YouTube", () => {
  const map = ident(["tieu_de", "ngay_dang", "luot_xem"]);
  const vid = (n: number, views: number): Row => ({ tieu_de: `Video ${n}`, ngay_dang: addDays("2026-11-01", -n * 3), luot_xem: views });
  it("lâu không đăng video và video mới thấp hơn nhiều so với trước", () => {
    const rows = [...[0, 1, 2].map((n) => vid(n, 100)), ...Array.from({ length: 10 }, (_, i) => vid(i + 3, 1_000))];
    const t = computeSourceTodos(profile("youtube"), rows, map, TODAY);
    expect(kinds(t)).toContain("yt_no_upload");
    expect(kinds(t)).toContain("yt_underperform");
    expect(t.find((x) => x.kind === "yt_best")!.subject).toBe("Video 3");
  });
  it("không áp dụng cảnh báo dữ liệu cũ cho danh sách video", () => {
    const t = computeSourceTodos(profile("youtube"), [vid(0, 5), vid(1, 5), vid(2, 5)], map, TODAY);
    expect(kinds(t)).not.toContain("stale_data");
  });
  it("đăng đều thì không nhắc", () => {
    const rows = Array.from({ length: 12 }, (_, i) => ({ tieu_de: `V${i}`, ngay_dang: addDays(addDays(TODAY, -2), -i * 3), luot_xem: 1_000 }));
    expect(kinds(computeSourceTodos(profile("youtube"), rows, map, TODAY))).toEqual(["yt_best"]);
  });
});

describe("website (GA4)", () => {
  const map = ident(["ngay", "nguon", "trang", "luot_truy_cap", "ty_le_thoat", "chuyen_doi"]);
  const end = addDays(TODAY, -1);
  const rows = days(end, 14, (i, d) => {
    const late = i >= 7;
    return [
      { ngay: d, nguon: "Organic", trang: "/home", luot_truy_cap: late ? 100 : 300, ty_le_thoat: late ? 60 : 40, chuyen_doi: late ? 2 : 6 },
      { ngay: d, nguon: "Facebook", trang: "/bao-gia", luot_truy_cap: 200, ty_le_thoat: 85, chuyen_doi: 4 },
    ];
  });
  const t = computeSourceTodos(profile("web"), rows, map, TODAY);
  it("lượt truy cập giảm, chuyển đổi giảm, tỷ lệ thoát tăng", () => {
    expect(kinds(t)).toContain("web_traffic_drop");
    expect(kinds(t)).toContain("web_conv_drop");
    expect(kinds(t)).toContain("web_bounce_up");
    expect(t.find((x) => x.kind === "web_traffic_drop")!.params.pct as number).toBeCloseTo(((2100 + 1400 - (700 + 1400)) / (2100 + 1400)) * 100, 6);
  });
  it("nguồn truy cập tụt mạnh và trang thoát cao được nêu đúng tên", () => {
    expect(t.filter((x) => x.kind === "web_source_drop").map((x) => x.subject)).toEqual(["Organic"]);
    expect(t.filter((x) => x.kind === "web_page_bounce").map((x) => x.subject)).toEqual(["/bao-gia"]);
  });
});

describe("SEO (Search Console)", () => {
  const map = ident(["ngay", "truy_van", "nhap_chuot", "hien_thi", "vi_tri"]);
  const end = addDays(TODAY, -1);
  const rows = days(end, 28, (i, d) => [
    { ngay: d, truy_van: "gần trang 1", nhap_chuot: 1, hien_thi: 50, vi_tri: 12 },
    { ngay: d, truy_van: "đã top", nhap_chuot: 30, hien_thi: 100, vi_tri: 2 },
    { ngay: d, truy_van: "ít nhấp", nhap_chuot: 0, hien_thi: 60, vi_tri: 6 },
    { ngay: d, truy_van: "quá xa", nhap_chuot: 0, hien_thi: 60, vi_tri: 40 },
  ]);
  const t = computeSourceTodos(profile("seo"), rows, map, TODAY);
  it("từ khóa vị trí 8–20 đáng đẩy lên trang 1", () => {
    expect(t.filter((x) => x.kind === "seo_near_page1").map((x) => x.subject)).toEqual(["gần trang 1"]);
    expect(t.find((x) => x.kind === "seo_near_page1")!.params.position as number).toBeCloseTo(12, 9);
  });
  it("từ khóa hiển thị nhiều, ở trang 1 mà CTR dưới 1% cần viết lại tiêu đề", () => {
    expect(t.filter((x) => x.kind === "seo_low_ctr").map((x) => x.subject)).toEqual(["ít nhấp"]);
  });
  it("lượt nhấp giảm", () => {
    const dropping = days(end, 14, (i, d) => [{ ngay: d, truy_van: "a", nhap_chuot: i >= 7 ? 40 : 100, hien_thi: 1000, vi_tri: 3 }]);
    expect(kinds(computeSourceTodos(profile("seo"), dropping, map, TODAY))).toContain("seo_clicks_drop");
  });
});

describe("gộp việc", () => {
  const t = (id: string, priority: VTodo["priority"]): VTodo => ({ id, vertical: "ad", kind: "ad_cpa_up", priority, params: {}, href: "/" });
  it("bỏ trùng mã và xếp theo mức quan trọng", () => {
    const out = mergeTodos([[t("a", "medium"), t("b", "high")], [t("a", "medium"), t("c", "data")]]);
    expect(out.map((x) => x.id)).toEqual(["c", "b", "a"]);
  });
  it("giới hạn số việc", () => {
    expect(mergeTodos([Array.from({ length: 30 }, (_, i) => t(`x${i}`, "low"))], 5)).toHaveLength(5);
  });
  it("việc nối dữ liệu có mã riêng cho từng vertical", () => {
    expect(connectDataTodo("ad").id).not.toBe(connectDataTodo("digital").id);
  });
});

describe("tích hợp", () => {
  const sampleTodos = () =>
    PROFILES.flatMap((p) => {
      const t = getTemplateEntry(p.templateId)!.template;
      const last = t.sampleRows.map((r) => String(r[p.dateRole])).sort().at(-1)!;
      // "Hôm nay" ngay sau dữ liệu mẫu để không bị coi là báo cáo cũ.
      return computeSourceTodos(p, t.sampleRows as Row[], ident(t.slots.map((x) => x.key)), addDays(last, 1));
    });
  it("chạy được trên dữ liệu mẫu của mọi mẫu dashboard, mã việc không trùng", () => {
    const t = sampleTodos();
    expect(new Set(t.map((x) => x.id)).size).toBe(t.length);
  });
  it("mọi việc đều soạn được câu chữ đầy đủ và mã hợp lệ với API đánh dấu xong", () => {
    const all: VTodo[] = [
      ...sampleTodos(),
      ...(["ad", "social", "digital"] as const).map((v) => connectDataTodo(v)),
    ];
    for (const t of all) {
      const x = verticalTodoText(t);
      expect(x.title.length, t.kind).toBeGreaterThan(3);
      expect(x.detail.length, t.kind).toBeGreaterThan(10);
      expect(x.title + x.detail, t.kind).not.toMatch(/undefined|NaN|\[object/);
      expect(ActionInput.safeParse({ source: "todo", kind: "vertical_todo", todoKey: t.id, subjectName: x.title.slice(0, 200) }).success, t.id).toBe(true);
    }
  });
  it("mọi loại việc đều có câu chữ (không loại nào bị bỏ sót khi thêm mới)", () => {
    const kindsList: VTodo["kind"][] = ["connect_data", "stale_data", "missing_columns", "ad_no_result", "ad_roas_low", "ad_cpa_up", "ad_ctr_low", "so_followers_loss", "so_reach_drop", "so_engagement_drop", "so_no_posts", "yt_no_upload", "yt_underperform", "yt_best", "web_traffic_drop", "web_bounce_up", "web_conv_drop", "web_source_drop", "web_page_bounce", "seo_clicks_drop", "seo_near_page1", "seo_low_ctr"];
    for (const kind of kindsList) {
      const x = verticalTodoText({ id: `ad:${kind}:x`, vertical: "ad", kind, priority: "medium", subject: "X", params: { spend: 1, revenue: 1, roas: 1, cpa: 1, prevCpa: 1, pct: 10, ctr: 0.01, impressions: 5 }, href: "/" });
      expect(x.title, kind).toBeTruthy();
    }
  });
});
