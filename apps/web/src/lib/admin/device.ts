/**
 * Quyết định truy cập theo thiết bị xác thực (hàm thuần, có test).
 *  - Chưa gắn yếu tố nào (`boundFactorId` null): chỉ đăng ký được khi chủ sở hữu đã mở cửa sổ đăng ký (`windowOpen`); ngoài cửa sổ thì
 *    "need_approval", dù người dùng có tự đăng ký TOTP bằng API cũng không được tính.
 *  - Đã gắn: yếu tố TOTP đã xác nhận của tài khoản phải ĐÚNG MỘT và là yếu tố đã gắn. Có yếu tố lạ (kẻ khác tự thêm) thì từ chối hết.
 */
export type DeviceDecision =
  | { kind: "ok" }
  | { kind: "bind"; factorId: string }
  | { kind: "need_enroll" }
  | { kind: "need_mfa"; factorId: string }
  | { kind: "need_approval" };

export function deviceDecision(i: { boundFactorId: string | null; windowOpen: boolean; verifiedFactorIds: readonly string[]; aal2Fresh: boolean }): DeviceDecision {
  const ids = i.verifiedFactorIds;
  if (!i.boundFactorId) {
    if (!i.windowOpen) return { kind: "need_approval" };
    if (ids.length === 0) return { kind: "need_enroll" };
    if (ids.length > 1) return { kind: "need_approval" };
    return i.aal2Fresh ? { kind: "bind", factorId: ids[0]! } : { kind: "need_mfa", factorId: ids[0]! };
  }
  if (ids.length !== 1 || ids[0] !== i.boundFactorId) return { kind: "need_approval" };
  return i.aal2Fresh ? { kind: "ok" } : { kind: "need_mfa", factorId: i.boundFactorId };
}
