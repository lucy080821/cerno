import { createHmac, timingSafeEqual } from "node:crypto";

/**
 * Phần thuần của PayOS: ký và kiểm chữ ký (không gọi mạng, dùng được trong test).
 * Quy tắc theo tài liệu PayOS v2: sắp xếp khoá theo thứ tự tăng dần, ghép thành `k=v` nối bằng `&`
 * (giá trị null/undefined thành chuỗi rỗng, object thành JSON), rồi HMAC-SHA256 hex bằng checksum key.
 * CHƯA kiểm chứng với tài khoản PayOS thật: việc đầu tiên khi có khoá là thử một đơn và đối chiếu chữ ký.
 */

type Scalar = string | number | boolean | null | undefined;

const toText = (v: unknown): string => {
  if (v === null || v === undefined) return "";
  if (typeof v === "object") return JSON.stringify(v);
  return String(v);
};

/** Chuỗi cần ký: các cặp `k=v` đã sắp khoá, nối bằng `&`. */
export function signingString(data: Record<string, unknown>): string {
  return Object.keys(data)
    .sort()
    .map((k) => `${k}=${toText(data[k as keyof typeof data] as Scalar)}`)
    .join("&");
}

export function sign(data: Record<string, unknown>, checksumKey: string): string {
  return createHmac("sha256", checksumKey).update(signingString(data)).digest("hex");
}

/** Kiểm chữ ký bằng so sánh hằng thời gian. */
export function verifySignature(data: Record<string, unknown>, signature: string, checksumKey: string): boolean {
  if (!signature || !checksumKey) return false;
  const want = Buffer.from(sign(data, checksumKey), "utf8");
  const got = Buffer.from(signature, "utf8");
  return got.length === want.length && timingSafeEqual(got, want);
}
