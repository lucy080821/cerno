import { describe, expect, it } from "vitest";
import { reviewState, type ReviewRow } from "./review";

const row: ReviewRow = { status: "pending", content_hash: "a", expires_at: "2026-12-30T00:00:00Z", revoked_at: null };
const now = Date.parse("2026-12-24T00:00:00Z");

describe("reviewState", () => {
  it("chỉ duyệt được khi còn hạn, đúng nội dung và bài còn giữ ở nháp", () => {
    expect(reviewState(row, "a", true, now)).toBe("pending");
    expect(reviewState(row, "b", true, now)).toBe("stale");
    expect(reviewState(row, null, true, now)).toBe("stale");
    expect(reviewState(row, "a", false, now)).toBe("stale");
    expect(reviewState(row, "a", true, Date.parse("2026-12-31T00:00:00Z"))).toBe("expired");
  });
  it("đã duyệt mà sửa nội dung thì phải duyệt lại; thu hồi thắng mọi trạng thái", () => {
    expect(reviewState({ ...row, status: "approved" }, "a", false, now)).toBe("approved");
    expect(reviewState({ ...row, status: "approved" }, "b", false, now)).toBe("stale");
    expect(reviewState({ ...row, status: "approved", revoked_at: "x" }, "a", false, now)).toBe("revoked");
  });
});
