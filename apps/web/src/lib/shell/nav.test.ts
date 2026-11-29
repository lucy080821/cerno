import { describe, expect, it } from "vitest";
import { NAV, activeKey, navFor, type NavItem } from "./nav";

const items = (n: ReturnType<typeof navFor>) => n.filter((x): x is NavItem => "href" in x);

describe("navFor", () => {
  it("host gốc và ecom giữ menu đầy đủ", () => {
    expect(navFor(null)).toBe(NAV);
    expect(navFor("ecom")).toBe(NAV);
  });
  it("vertical không bán hàng bỏ các trang chỉ dành cho đơn hàng, thêm trang chủ riêng", () => {
    const keys = items(navFor("ad")).map((i) => i.key);
    expect(keys[0]).toBe("home");
    for (const k of ["orders", "products", "costs", "profit", "returns", "todos", "overview"]) expect(keys).not.toContain(k);
    for (const k of ["sources", "dashboards", "ai", "alerts", "reports", "templates", "sharing"]) expect(keys).toContain(k);
  });
  it("không còn nhóm trống (nhóm liền nhau hoặc nằm cuối)", () => {
    const n = navFor("social");
    n.forEach((e, i) => {
      if ("group" in e) expect(i < n.length - 1 && "href" in n[i + 1]!, e.group).toBe(true);
    });
  });
  it("activeKey: '/' là trang chủ vertical, trang con theo đường dẫn", () => {
    expect(activeKey("/", navFor("digital"))).toBe("home");
    expect(activeKey("/", NAV)).toBeNull();
    expect(activeKey("/sources/x", navFor("digital"))).toBe("sources");
  });
});
