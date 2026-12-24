import { NextResponse } from "next/server";
import { sameOrigin } from "@/lib/account-utils";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { requireUser } from "@/lib/server/session-user";
import { createRateLimiter } from "@/lib/server/rate-limit";
import { membershipOf } from "@/lib/server/profit";
import { sendMail } from "@/lib/server/mail";
import { FeedbackInput, MAX_FEEDBACK_IMAGES, MAX_FEEDBACK_IMAGE_BYTES, cleanPage, feedbackEmail } from "@/lib/feedback/feedback";
import { removeFeedbackImages, saveFeedbackImages } from "@/lib/server/feedback-images";
import { isJpeg } from "@/lib/publish/frames";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const limited = createRateLimiter(5, 10 * 60_000);

/** Nơi nhận thư báo góp ý mới: FEEDBACK_EMAIL, không có thì info@cerno.cloud. */
function inbox(): string | null {
  const to = process.env.FEEDBACK_EMAIL || "info@cerno.cloud";
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to) ? to : null;
}

/**
 * Nhận góp ý từ nút "Góp ý" ở thanh trên cùng. Lưu vào bảng `feedback` (migration 0035) và gửi thư báo cho chủ Cerno;
 * chỉ cần MỘT trong hai thành công là coi như đã nhận (chưa chạy migration thì vẫn nhận được qua email).
 * Ảnh (JPEG, tối đa 10) lưu ở bucket riêng tư cho trang quản trị và đính kèm thư; cả hai cùng hỏng thì trả `imagesLost` để người dùng biết.
 */
export async function POST(req: Request) {
  if (!sameOrigin(req.headers.get("origin"), req.headers.get("host"))) return NextResponse.json({ error: "Yêu cầu không hợp lệ" }, { status: 403 });
  const supabase = await createClient();
  const auth = await requireUser(supabase);
  if ("response" in auth) return auth.response;
  if (limited(auth.user.id)) return NextResponse.json({ error: "Bạn gửi hơi nhiều, thử lại sau ít phút nhé." }, { status: 429 });

  if (Number(req.headers.get("content-length") ?? 0) > MAX_FEEDBACK_IMAGES * MAX_FEEDBACK_IMAGE_BYTES + 64 * 1024) return NextResponse.json({ error: "Ảnh quá lớn, hãy chọn ảnh khác." }, { status: 413 });
  let data: unknown = null;
  let blobs: FormDataEntryValue[] = [];
  try {
    const form = await req.formData();
    data = JSON.parse(String(form.get("data")));
    blobs = form.getAll("image");
  } catch {
    /* data = null bị từ chối ngay dưới */
  }
  const parsed = FeedbackInput.safeParse(data);
  if (!parsed.success) return NextResponse.json({ error: "Nội dung góp ý không hợp lệ" }, { status: 400 });
  if (blobs.length > MAX_FEEDBACK_IMAGES) return NextResponse.json({ error: "Tối đa 10 ảnh cho mỗi góp ý." }, { status: 400 });
  const images: Buffer[] = [];
  for (const b of blobs) {
    const bytes = b instanceof Blob && b.size <= MAX_FEEDBACK_IMAGE_BYTES ? Buffer.from(await b.arrayBuffer()) : null;
    if (!bytes || !isJpeg(bytes)) return NextResponse.json({ error: "Không đọc được ảnh. Hãy chọn ảnh JPG, PNG hoặc WebP." }, { status: 400 });
    images.push(bytes);
  }
  const f = parsed.data;
  const user = auth.user;
  const email = f.contact === false ? null : (user.email ?? null);
  const meta = (user.user_metadata ?? {}) as Record<string, unknown>;
  const name = f.contact === false ? null : String(meta.full_name ?? meta.name ?? "").slice(0, 120) || null;
  const page = cleanPage(f.page);
  const member = await membershipOf(supabase, user.id).catch(() => null);

  let stored = false;
  let saved: string[] = [];
  try {
    const admin = createAdminClient();
    const id = crypto.randomUUID();
    saved = await saveFeedbackImages(admin, id, images);
    const { error } = await admin.from("feedback").insert({
      id,
      name,
      images: saved,
      user_id: user.id,
      email,
      workspace_id: member?.workspaceId ?? null,
      kind: f.kind,
      rating: f.rating ?? null,
      message: f.message,
      page,
    });
    if (error) {
      console.error("[api/feedback] lưu", error.code, error.message);
      await removeFeedbackImages(admin, saved);
    } else stored = true;
  } catch (e) {
    console.error("[api/feedback] lưu", e instanceof Error ? e.message : e);
  }

  let mailed = false;
  const to = inbox();
  if (to) {
    const m = feedbackEmail({ kind: f.kind, rating: f.rating, message: f.message, page, email, name });
    const res = await sendMail({ to, subject: m.subject, html: m.html, text: m.text, replyTo: email ?? undefined, files: images.map((content, i) => ({ filename: `gop-y-${i + 1}.jpg`, content, contentType: "image/jpeg" })) }).catch(() => null);
    mailed = !!res?.ok;
  }

  if (!stored && !mailed) return NextResponse.json({ error: "Chưa gửi được góp ý, bạn thử lại sau ít phút nhé." }, { status: 503 });
  return NextResponse.json({ ok: true, imagesLost: !mailed && saved.length < images.length });
}
