import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { FEEDBACK_IMAGE_DAYS } from "@/lib/feedback/feedback";

/** Bucket riêng tư chứa ảnh đính kèm góp ý (migration 0058). */
const BUCKET = "feedback-images";

/** Lưu ảnh của một góp ý, trả đường dẫn các ảnh lưu được. Đường dẫn chỉ có mã góp ý để góp ý ẩn danh không lộ người gửi. */
export async function saveFeedbackImages(admin: SupabaseClient, id: string, images: Buffer[]): Promise<string[]> {
  const done = await Promise.all(
    images.map(async (bytes, i) => {
      const path = `${id}/${i + 1}.jpg`;
      const { error } = await admin.storage.from(BUCKET).upload(path, bytes, { contentType: "image/jpeg" });
      if (error) console.error("[feedback] upload", error.message);
      return error ? null : path;
    }),
  );
  return done.filter((p): p is string => !!p);
}

export async function removeFeedbackImages(admin: SupabaseClient, paths: string[]): Promise<void> {
  if (!paths.length) return;
  const { error } = await admin.storage.from(BUCKET).remove(paths);
  if (error) throw new Error(error.message);
}

/** Link xem ảnh trong 1 giờ, theo đường dẫn. */
export async function feedbackImageUrls(admin: SupabaseClient, paths: string[]): Promise<Map<string, string>> {
  if (!paths.length) return new Map();
  const { data } = await admin.storage.from(BUCKET).createSignedUrls(paths, 3600);
  return new Map((data ?? []).flatMap((d) => (d.path && d.signedUrl ? [[d.path, d.signedUrl] as const] : [])));
}

/** Xoá ảnh của góp ý quá hạn lưu, giữ lại phần chữ. Xoá file hỏng thì ném lỗi TRƯỚC khi quên đường dẫn, để lần sau thử lại. */
export async function purgeFeedbackImages(admin: SupabaseClient, now: Date): Promise<number> {
  const before = new Date(now.getTime() - FEEDBACK_IMAGE_DAYS * 86_400_000).toISOString();
  const { data, error } = await admin.from("feedback").select("id, images").lt("created_at", before).neq("images", "{}").limit(50);
  if (error || !data?.length) return 0;
  const rows = data as { id: string; images: string[] }[];
  await removeFeedbackImages(admin, rows.flatMap((r) => r.images));
  await admin.from("feedback").update({ images: [] }).in("id", rows.map((r) => r.id));
  return rows.length;
}

/** Tài khoản sắp bị xoá: xoá ảnh, tên và email trong các góp ý của họ; phần chữ giữ lại dưới dạng ẩn danh. */
export async function anonymizeFeedback(admin: SupabaseClient, userId: string): Promise<void> {
  const { data, error } = await admin.from("feedback").select("images").eq("user_id", userId);
  if (error) throw new Error(error.message);
  await removeFeedbackImages(admin, (data as { images: string[] }[]).flatMap((r) => r.images));
  const { error: e } = await admin.from("feedback").update({ images: [], name: null, email: null }).eq("user_id", userId);
  if (e) throw new Error(e.message);
}
