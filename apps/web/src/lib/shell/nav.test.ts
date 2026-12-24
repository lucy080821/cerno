import { describe, expect, it } from "vitest";
import { NAV, activeKey, navFor, publishTabOf, verticalSubtitle, type NavItem } from "./nav";
import { VERTICALS, isPublishOnly, verticalById } from "@/lib/verticals/registry";

const items = (n: ReturnType<typeof navFor>) => n.filter((x): x is NavItem => "href" in x);
const OTHERS = VERTICALS.filter((v) => v.id !== "ecom" && !isPublishOnly(v.id)).map((v) => v.id);
/** Trang có thật trong nhóm (app) để menu không trỏ vào ngõ cụt. */
const PAGES = new Set(["/", "/sources", "/templates", "/dashboards", "/ai", "/todos", "/alerts", "/reports", "/sharing", "/insights", "/publish", "/edit"]);
/** Mục chỉ có ở một subdomain (không có trong menu gốc). */
const VERTICAL_ONLY = new Set(["publish"]);

describe("navFor", () => {
  it("host gốc và ecom giữ menu đầy đủ", () => {
    expect(navFor(null)).toBe(NAV);
    expect(navFor("ecom")).toBe(NAV);
  });
  it("mỗi subdomain có thanh bên riêng: trang chủ đứng đầu, không có trang chỉ dành cho đơn hàng", () => {
    for (const v of OTHERS) {
      const keys = items(navFor(v)).map((i) => i.key);
      expect(keys[0], v).toBe("home");
      for (const k of ["orders", "products", "costs", "profit", "returns", "overview"]) expect(keys, v).not.toContain(k);
    }
  });
  it("subdomain nào cũng có Việc cần làm (kèm huy hiệu), cảnh báo, dashboard, nguồn dữ liệu và hỏi AI", () => {
    for (const v of OTHERS) {
      const n = items(navFor(v));
      for (const k of ["todos", "alerts", "dashboards", "sources", "ai", "reports", "sharing", "templates"]) expect(n.map((i) => i.key), v).toContain(k);
      expect(n.find((i) => i.key === "todos")!.badge, v).toBe("todos");
      expect(n.find((i) => i.key === "alerts")!.badge, v).toBe("alertsFiring");
    }
  });
  it("thiết kế theo đặc thù: tên nhóm và tên mục khác nhau giữa các subdomain", () => {
    const labels = (v: (typeof OTHERS)[number]) => items(navFor(v)).map((i) => i.label).join("|");
    expect(new Set(OTHERS.map(labels)).size).toBe(OTHERS.length);
    const todo = (v: (typeof OTHERS)[number]) => items(navFor(v)).find((i) => i.key === "todos")!.label;
    expect(new Set(OTHERS.map(todo)).size).toBe(OTHERS.length);
    const groups = (v: (typeof OTHERS)[number]) => navFor(v).filter((e) => "group" in e).map((e) => (e as { group: string }).group).join("|");
    expect(new Set(OTHERS.map(groups)).size).toBe(OTHERS.length);
  });
  it("mục luôn trỏ tới trang có thật, khoá không trùng, mỗi nhóm có ít nhất một mục", () => {
    for (const v of OTHERS) {
      const n = navFor(v);
      const keys = items(n).map((i) => i.key);
      expect(new Set(keys).size, v).toBe(keys.length);
      for (const i of items(n)) expect(PAGES.has(i.href), `${v} ${i.href}`).toBe(true);
      n.forEach((e, i) => {
        if ("group" in e) expect(i < n.length - 1 && "href" in n[i + 1]!, `${v} ${e.group}`).toBe(true);
      });
    }
  });
  it("khoá giữ nguyên menu gốc để thanh bên mở cây con và tính huy hiệu đúng", () => {
    const base = new Map(items(NAV).map((i) => [i.key, i.href]));
    for (const v of OTHERS) for (const i of items(navFor(v))) if (i.key !== "home" && !VERTICAL_ONLY.has(i.key)) expect(base.get(i.key), `${v} ${i.key}`).toBe(i.href);
  });
  it("trang chủ của subdomain là trang Phân tích (có thanh bên), không phải trang giới thiệu '/'", () => {
    for (const v of OTHERS) {
      const home = items(navFor(v)).find((i) => i.key === "home")!;
      expect(home.href, v).toBe("/insights");
      expect(home.href, v).toBe(verticalById(v).entry);
    }
    expect(verticalById("ecom").entry).toBe("/overview");
  });
  it("activeKey: trang Phân tích sáng mục trang chủ, trang con theo đường dẫn", () => {
    expect(activeKey("/insights", navFor("digital"))).toBe("home");
    expect(activeKey("/", NAV)).toBeNull();
    expect(activeKey("/sources/x", navFor("digital"))).toBe("sources");
    expect(activeKey("/todos", navFor("ad"))).toBe("todos");
  });
});

describe("subdomain chỉ còn Đăng bài", () => {
  it("thanh bên có Sửa video (tính năng riêng), bảy tab của Đăng bài, Hỏi AI về media và Cài đặt; trang đầu là /publish", () => {
    const n = navFor("social");
    const items = n.filter((e) => "href" in e).map((e) => ("href" in e ? [e.key, e.href] : []));
    expect(items).toEqual([
      ["publish", "/publish"],
      ["publish-images", "/publish?tab=images"],
      ["edit", "/edit"],
      ["publish-ideas", "/publish?tab=ideas"],
      ["ai", "/ai"],
      ["publish-calendar", "/publish?tab=calendar"],
      ["publish-posts", "/publish?tab=posts"],
      ["publish-analytics", "/publish?tab=analytics"],
      ["publish-accounts", "/publish?tab=accounts"],
      ["settings", "/settings"],
    ]);
    expect(verticalById("social").entry).toBe("/publish");
  });
  it("activeKey chọn đúng tab theo ?tab=, không có thì thư viện", () => {
    const n = navFor("social");
    expect(activeKey("/publish", n)).toBe("publish");
    expect(activeKey("/publish", n, "")).toBe("publish");
    expect(activeKey("/publish", n, "tab=bogus")).toBe("publish");
    expect(activeKey("/publish", n, "tab=calendar")).toBe("publish-calendar");
    expect(activeKey("/publish", n, "tab=images&tag=x")).toBe("publish-images");
    expect(activeKey("/settings", n, "s=ai")).toBe("settings");
    expect(activeKey("/ai", n, "tab=calendar")).toBe("ai");
  });
  it("publishTabOf chỉ nhận tab hợp lệ", () => {
    expect(publishTabOf("posts")).toBe("posts");
    expect(publishTabOf("x")).toBe("library");
    expect(publishTabOf(null)).toBe("library");
  });
  it("chỉ social đang bị giới hạn; subdomain khác giữ đủ menu", () => {
    expect(VERTICALS.filter((v) => isPublishOnly(v.id)).map((v) => v.id)).toEqual(["social"]);
  });
  it("dòng phụ không nhắc nguồn dữ liệu", () => {
    expect(verticalSubtitle("social", 0)).toBe(verticalSubtitle("social", 5));
  });
});

describe("verticalSubtitle", () => {
  it("nói về dữ liệu của chính subdomain, kể cả khi chưa có nguồn nào", () => {
    for (const v of OTHERS) {
      expect(verticalSubtitle(v, 0), v).not.toBe("");
      expect(verticalSubtitle(v, 3), v).toContain("3");
      expect(verticalSubtitle(v, 0)).not.toContain("đơn hàng");
    }
  });
});
