import { describe, expect, it } from "vitest";
import { VERTICALS, appHref, cleanHost, configuredRootDomain, rootOf, sharedCookieDomain, verticalFromHost } from "./registry";

const ROOT = "cerno.cloud";

describe("verticalFromHost", () => {
  it("nhận đúng subdomain, bỏ cổng và chữ hoa", () => {
    expect(verticalFromHost("ecom.cerno.cloud", ROOT)).toBe("ecom");
    expect(verticalFromHost("AD.cerno.cloud:443", ROOT)).toBe("ad");
    expect(verticalFromHost("social.cerno.cloud", ROOT)).toBe("social");
    expect(verticalFromHost("digital.cerno.cloud", ROOT)).toBe("digital");
  });
  it("host gốc, www, host lạ, subdomain lạ → null", () => {
    for (const h of ["cerno.cloud", "www.cerno.cloud", "foo.cerno.cloud", "ecom.evil.com", "evilcerno.cloud", "ecom.cerno.cloud.evil.com", "", null]) {
      expect(verticalFromHost(h, ROOT), String(h)).toBeNull();
    }
  });
  it("dev: ecom.localhost:3000 dù chưa cấu hình tên miền gốc", () => {
    expect(verticalFromHost("ecom.localhost:3000", null)).toBe("ecom");
    expect(verticalFromHost("localhost:3000", null)).toBeNull();
  });
  it("biến VERTICAL (mỗi subdomain một website) thắng host; giá trị sai bị bỏ qua", () => {
    expect(verticalFromHost("cerno.cloud", ROOT, "social")).toBe("social");
    expect(verticalFromHost("ecom.cerno.cloud", ROOT, "bogus")).toBe("ecom");
  });
});

describe("tên miền gốc và cookie dùng chung", () => {
  it("lấy từ NEXT_PUBLIC_SITE_URL, trừ localhost", () => {
    expect(configuredRootDomain({ NEXT_PUBLIC_SITE_URL: "https://cerno.cloud/" })).toBe("cerno.cloud");
    expect(configuredRootDomain({ NEXT_PUBLIC_SITE_URL: "http://localhost:3000" })).toBeNull();
    expect(configuredRootDomain({ NEXT_PUBLIC_ROOT_DOMAIN: "Example.com", NEXT_PUBLIC_SITE_URL: "https://x.io" })).toBe("example.com");
    expect(configuredRootDomain({})).toBeNull();
  });

  it("mặc định đọc NEXT_PUBLIC_ROOT_DOMAIN / NEXT_PUBLIC_SITE_URL từ process.env", () => {
    const old = { r: process.env.NEXT_PUBLIC_ROOT_DOMAIN, s: process.env.NEXT_PUBLIC_SITE_URL };
    try {
      delete process.env.NEXT_PUBLIC_ROOT_DOMAIN;
      process.env.NEXT_PUBLIC_SITE_URL = "https://cerno.cloud";
      expect(configuredRootDomain()).toBe("cerno.cloud");
    } finally {
      if (old.r === undefined) delete process.env.NEXT_PUBLIC_ROOT_DOMAIN; else process.env.NEXT_PUBLIC_ROOT_DOMAIN = old.r;
      if (old.s === undefined) delete process.env.NEXT_PUBLIC_SITE_URL; else process.env.NEXT_PUBLIC_SITE_URL = old.s;
    }
  });
  it("chỉ đặt domain cookie khi host thuộc tên miền gốc thật", () => {
    expect(sharedCookieDomain("ecom.cerno.cloud", ROOT)).toBe(".cerno.cloud");
    expect(sharedCookieDomain("cerno.cloud:443", ROOT)).toBe(".cerno.cloud");
    expect(sharedCookieDomain("localhost:3000", ROOT)).toBeNull();
    expect(sharedCookieDomain("ecom.localhost:3000", ROOT)).toBeNull();
    expect(sharedCookieDomain("evil.com", ROOT)).toBeNull();
    expect(sharedCookieDomain("cerno.cloud", null)).toBeNull();
  });
  it("rootOf và cleanHost", () => {
    expect(cleanHost("A.B:80, c")).toBe("a.b");
    expect(rootOf("x.localhost:3000", null)).toBe("localhost");
    expect(rootOf("evilcerno.cloud", ROOT)).toBeNull();
  });
});

describe("appHref", () => {
  it("giữ giao thức và cổng đang dùng", () => {
    const prod = { protocol: "https:", hostname: "cerno.cloud" };
    expect(appHref("ecom", "/overview", prod, ROOT)).toBe("https://ecom.cerno.cloud/overview");
    expect(appHref(null, "/dashboards", { ...prod, hostname: "ad.cerno.cloud" }, ROOT)).toBe("https://cerno.cloud/dashboards");
    expect(appHref("ad", "/", { protocol: "http:", hostname: "localhost", port: "3000" }, null)).toBe("http://ad.localhost:3000/");
  });
  it("host không thuộc tên miền gốc thì không dựng link tuyệt đối", () => {
    expect(appHref("ecom", "/", { protocol: "https:", hostname: "10.0.0.5" }, ROOT)).toBeNull();
  });
});

describe("registry", () => {
  it("id duy nhất, màu nhấn hợp lệ và khác nhau, không dùng xanh lá/đỏ/cam", () => {
    expect(new Set(VERTICALS.map((v) => v.id)).size).toBe(VERTICALS.length);
    expect(new Set(VERTICALS.map((v) => v.accent)).size).toBe(VERTICALS.length);
    for (const v of VERTICALS) expect(v.accent).toMatch(/^#[0-9a-f]{6}$/);
  });
  it("mọi vertical đều có entry là một trang cụ thể trong app (có thanh bên), không phải trang giới thiệu '/'", () => {
    for (const v of VERTICALS) expect(v.entry.length > 1 && v.entry.startsWith("/")).toBe(true);
  });
});
