/** Phải nhập lại mã TOTP sau khoảng này (giây). */
export const MFA_MAX_AGE_SEC = 8 * 3600;

export interface AuthMethod { method: string; timestamp: number }

/** Lần xác thực TOTP gần nhất còn trong hạn không (timestamp tính bằng giây, như claim `amr` của Supabase). */
export function totpFresh(methods: readonly (AuthMethod | string)[] | null | undefined, nowMs: number = Date.now(), maxAgeSec: number = MFA_MAX_AGE_SEC): boolean {
  const last = Math.max(0, ...(methods ?? []).filter((m): m is AuthMethod => typeof m === "object" && m.method === "totp" && Number.isFinite(m.timestamp)).map((m) => m.timestamp));
  return last > 0 && nowMs / 1000 - last <= maxAgeSec;
}
