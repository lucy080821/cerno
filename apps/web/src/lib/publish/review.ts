/** Link khách duyệt bài: phần thuần dùng cả hai phía. */
export const REVIEW_DAYS = 14;
export const MAX_REVIEW_COMMENT = 1000;

export interface ReviewRow {
  status: "pending" | "approved" | "changes";
  content_hash: string;
  expires_at: string;
  revoked_at: string | null;
}

/** `stale` = nội dung đã đổi so với bản gửi khách (hoặc bài đã bị xoá/tự lên lịch) nên phải gửi duyệt lại. */
export type ReviewState = "pending" | "approved" | "changes" | "stale" | "expired" | "revoked";

/** `currentHash` null = bài không còn đủ; `drafts` = mọi bài vẫn đang giữ ở bản nháp. */
export function reviewState(r: ReviewRow, currentHash: string | null, drafts: boolean, now = Date.now()): ReviewState {
  if (r.revoked_at) return "revoked";
  if (currentHash !== r.content_hash) return "stale";
  if (r.status !== "pending") return r.status;
  if (!drafts) return "stale";
  return Date.parse(r.expires_at) <= now ? "expired" : "pending";
}

export interface ReviewInfo {
  id: string;
  state: ReviewState;
  comment: string | null;
  scheduleError: string | null;
  expiresAt: string;
}
