// Chữ chỉ có trong tiếng Việt (có dấu, đ, ơ, ư, ă).
const VI = /[ăâđêôơưàáảãạằắẳẵặầấẩẫậèéẻẽẹềếểễệìíỉĩịòóỏõọồốổỗộờớởỡợùúủũụừứửữựỳýỷỹỵ]/i;
// Từ tiếng Anh thông dụng KHÔNG trùng âm tiết tiếng Việt gõ không dấu (bỏ "the", "my", "do", "can"...).
const EN = /\b(what|which|how|why|when|where|who|this|these|have|has|are|is|was|were|should|does|did|with|from|show|list|week|month|videos|posts)\b/i;

/** Ngôn ngữ AI dùng để trả lời = ngôn ngữ của câu hỏi; không đoán được (câu quá ngắn, gõ không dấu) thì theo ngôn ngữ giao diện. */
export function questionLang(question: string, ui: "vi" | "en"): "vi" | "en" {
  if (VI.test(question.normalize("NFC"))) return "vi";
  return EN.test(question) ? "en" : ui;
}
