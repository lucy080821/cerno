import { NextResponse, type NextRequest } from "next/server";
import { FileError } from "@/lib/orders/csv";
import { readUpload, requireEditor } from "@/lib/orders/request";
import { createRateLimiter } from "@/lib/server/rate-limit";
import { createAdminClient } from "@/lib/supabase/admin";
import { inWorkspaceQueue } from "@/lib/server/workspace-queue";
import { UploadError, importTable, inspectFile } from "@/lib/uploads/file-source";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 120;

const limited = createRateLimiter(30, 10 * 60 * 1000);

/**
 * Tải file CSV/Excel BẤT KỲ làm nguồn dữ liệu (khác /api/orders: không phải file đơn hàng, không chuẩn hoá cột).
 * Trường `mode`: "inspect" (mặc định, chỉ xem trước kiểu cột và vài dòng, KHÔNG ghi) hoặc "import" (lưu).
 * `name` = tên nguồn; `replace` = id nguồn tải file cũ để THAY toàn bộ dòng bằng file mới.
 */
export async function POST(request: NextRequest) {
  const auth = await requireEditor();
  if (!auth.ok) return auth.response;
  if (limited(auth.user.id)) return NextResponse.json({ error: "Bạn thao tác quá nhanh, thử lại sau ít phút." }, { status: 429 });

  const up = await readUpload(request);
  if (up instanceof NextResponse) return up;
  const doImport = up.fields.mode === "import";
  try {
    const info = await inspectFile(up.data, up.filename, up.opts.sheet);
    if (!doImport) {
      return NextResponse.json({
        filename: info.filename,
        sheetNames: info.sheetNames,
        sheet: info.sheet,
        name: info.name,
        columns: info.table.columns,
        rowCount: info.table.rows.length,
        truncated: info.table.truncated,
        skippedBlank: info.table.skippedBlank,
        sample: info.table.rows.slice(0, 5),
      });
    }
    const result = await inWorkspaceQueue(auth.workspaceId, () =>
      importTable({
        user: auth.supabase,
        admin: createAdminClient(),
        userId: auth.user.id,
        workspaceId: auth.workspaceId,
        table: info.table,
        name: up.fields.name || info.name,
        sheetName: info.sheet,
        replaceId: up.fields.replace || undefined,
      }),
    );
    return NextResponse.json(result);
  } catch (e) {
    if (e instanceof FileError) return NextResponse.json({ error: e.message }, { status: 422 });
    if (e instanceof UploadError) return NextResponse.json({ error: e.message }, { status: e.status });
    console.error("[api/sources/upload]", e instanceof Error ? e.message : e);
    return NextResponse.json({ error: "Không đọc được file." }, { status: 500 });
  }
}
