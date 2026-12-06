import { describe, expect, it } from "vitest";
import { FeedbackInput, cleanPage, feedbackEmail } from "./feedback";

describe("góp ý", () => {
  it("kiểm dữ liệu gửi lên", () => {
    expect(FeedbackInput.safeParse({ kind: "idea", message: "  hay  " }).success).toBe(true);
    expect(FeedbackInput.safeParse({ kind: "idea", message: "   " }).success).toBe(false);
    expect(FeedbackInput.safeParse({ kind: "spam", message: "x" }).success).toBe(false);
    expect(FeedbackInput.safeParse({ kind: "bug", message: "x", rating: 6 }).success).toBe(false);
    expect(FeedbackInput.safeParse({ kind: "bug", message: "x".repeat(4001) }).success).toBe(false);
  });

  it("chỉ giữ đường dẫn, bỏ tham số và mảnh #", () => {
    expect(cleanPage("/view/abc?token=secret#x")).toBe("/view/abc");
    expect(cleanPage("https://evil.com/x")).toBeNull();
    expect(cleanPage(undefined)).toBeNull();
    expect(cleanPage("/editor/<script>")).toBe("/editor/script");
  });

  it("thư báo thoát HTML chữ người dùng gõ", () => {
    const m = feedbackEmail({ kind: "bug", rating: 4, message: "<img src=x onerror=1>", page: "/overview", email: "a@b.c", name: "An" });
    expect(m.html).not.toContain("<img");
    expect(m.html).toContain("&lt;img");
    expect(m.subject).toBe("[Góp ý Cerno] Báo lỗi · 4/5");
    expect(m.text).toContain("★★★★☆");
  });
});
