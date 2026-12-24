import { describe, expect, it } from "vitest";
import { FeedbackInput, cleanPage, feedbackEmail, feedbackSheet, replyUrl } from "./feedback";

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
  it("bảng Excel: giờ Việt Nam, nguyên văn nội dung, người không cho liên hệ ghi Ẩn danh", () => {
    const base = { id: "1", created_at: "2026-12-24T18:30:00Z", kind: "bug", rating: null, message: "a\nb", page: "/publish", status: "new" } as const;
    const [head, a, b] = feedbackSheet([{ ...base, name: "An", email: "a@b.c" }, { ...base, name: null, email: null }]);
    expect(a).toEqual([new Date("2026-12-25T01:30:00Z"), "Báo lỗi", null, "a\nb", "An", "a@b.c", "/publish", "Mới"]);
    expect(b![4]).toBe("Ẩn danh");
    expect(head).toHaveLength(a!.length);
  });
  it("link trả lời điền sẵn người nhận, trích lời khách và cắt lời quá dài", () => {
    const q = new URL(replyUrl({ email: "a+b@c.d", message: "dòng 1\ndòng 2 & 3" })).searchParams;
    expect(q.get("to")).toBe("a+b@c.d");
    expect(q.get("body")).toBe("\n\n> dòng 1\n> dòng 2 & 3");
    expect(replyUrl({ email: "a@b.c", message: "😀".repeat(4000) }).length).toBeLessThan(7000);
  });
});
