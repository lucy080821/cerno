/** Đọc body dạng chữ, DỪNG ngay khi quá `maxChars` (không nạp cả body khổng lồ vào bộ nhớ). Quá dài thì trả null. */
export async function readText(req: Request, maxChars: number): Promise<string | null> {
  if (!req.body) return "";
  const reader = req.body.getReader();
  const decoder = new TextDecoder();
  let text = "";
  for (;;) {
    const { done, value } = await reader.read();
    text += done ? decoder.decode() : decoder.decode(value, { stream: true });
    if (text.length > maxChars) {
      if (!done) await reader.cancel().catch(() => {});
      return null;
    }
    if (done) return text;
  }
}

/** Đọc body JSON có giới hạn; hỏng hoặc quá dài thì trả null (schema phía sau từ chối). */
export async function readJson(req: Request, maxChars = 64 * 1024): Promise<unknown> {
  try {
    const text = await readText(req, maxChars);
    return text === null ? null : JSON.parse(text);
  } catch {
    return null;
  }
}

/** Cho body hợp lệ có thể dài: báo cáo/cảnh báo nhiều bộ lọc, danh sách sản phẩm, webhook. */
export const LARGE_BODY = 512 * 1024;
