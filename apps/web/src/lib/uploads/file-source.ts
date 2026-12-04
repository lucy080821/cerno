import "server-only";
import { randomUUID } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { FileError, readSheets } from "@/lib/orders/files";
import { invalidateSourceCache } from "@/lib/server/row-cache";
import { evaluateAlertsAfterChange } from "@/lib/server/alerts/after-change";
import { writeSourceRows } from "@/lib/server/source-write";
import { MAX_ROWS_PER_WORKSPACE } from "@/lib/limits";
import { maxSourcesFor, sourceLimitMessage } from "@/lib/sources-limit";
import { tableFromRaw, type UploadTable } from "./table";
import { FILE_SOURCE_PREFIX, isReplaceableUpload, nameFromFile } from "./naming";

export class UploadError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
  }
}

export interface FileInspect {
  filename: string;
  /** Tên các sheet có dữ liệu. */
  sheetNames: string[];
  sheet: string;
  name: string;
  table: UploadTable;
}

/** Đọc file và nhận diện bảng ở sheet được chọn (mặc định sheet có dữ liệu đầu tiên). KHÔNG ghi gì. */
export async function inspectFile(data: Uint8Array, filename: string, sheet?: string): Promise<FileInspect> {
  const sheets = await readSheets(data, filename);
  const withData = sheets.map((s) => ({ name: s.name, table: tableFromRaw(s.rows) })).filter((s): s is { name: string; table: UploadTable } => !!s.table && s.table.rows.length > 0);
  if (!withData.length) throw new FileError("Không thấy bảng dữ liệu nào trong file: cần một dòng tiêu đề cột và ít nhất một dòng dữ liệu.");
  const picked = (sheet && withData.find((s) => s.name === sheet)) || withData[0]!;
  return { filename, sheetNames: withData.map((s) => s.name), sheet: picked.name, name: nameFromFile(filename), table: picked.table };
}

export interface ImportedFile {
  sourceId: string;
  rowCount: number;
  columns: number;
  replaced: boolean;
  truncated: boolean;
}

/**
 * Lưu một bảng thành nguồn dữ liệu của workspace (tạo mới, hoặc THAY toàn bộ dòng của nguồn tải file cũ khi có `replaceId`).
 * NGƯỜI GỌI giữ `inWorkspaceQueue` và đã kiểm quyền sửa. `user` = client của người dùng (RLS), `admin` = service role (ghi dòng).
 */
export async function importTable(args: {
  user: SupabaseClient;
  admin: SupabaseClient;
  userId: string;
  workspaceId: string;
  table: UploadTable;
  name: string;
  sheetName: string;
  replaceId?: string;
  /** Mã nguồn cố định khi tạo mới (vd kênh YouTube: một kênh một nguồn); mặc định là mã ngẫu nhiên của nguồn tải file. */
  spreadsheetId?: string;
}): Promise<ImportedFile> {
  const { user, admin, userId, workspaceId, table } = args;
  const name = args.name.trim().slice(0, 120) || "Dữ liệu tải lên";
  const columns = table.columns;

  // Hạn mức dòng của cả tài khoản (không tính chính nguồn đang được thay).
  let others = admin.from("data_sources").select("row_count").eq("workspace_id", workspaceId);
  if (args.replaceId) others = others.neq("id", args.replaceId);
  const { data: rest } = await others;
  const used = (rest ?? []).reduce((n, o) => n + ((o.row_count as number) ?? 0), 0);
  if (used + table.rows.length > MAX_ROWS_PER_WORKSPACE) {
    throw new UploadError(`Vượt hạn mức ${MAX_ROWS_PER_WORKSPACE.toLocaleString("vi-VN")} dòng dữ liệu của cả tài khoản. Hãy xóa bớt nguồn khác hoặc chỉ tải khoảng thời gian gần đây.`, 413);
  }

  let sourceId = args.replaceId;
  let created = false;
  if (sourceId) {
    const { data: src } = await user.from("data_sources").select("id, spreadsheet_id").eq("id", sourceId).eq("workspace_id", workspaceId).maybeSingle();
    if (!src || !isReplaceableUpload(String(src.spreadsheet_id))) throw new UploadError("Không tìm thấy nguồn tải file cần thay.", 404);
  } else {
    const { count } = await user.from("data_sources").select("id", { count: "exact", head: true }).eq("workspace_id", workspaceId);
    const maxSources = await maxSourcesFor(admin, workspaceId);
    if ((count ?? 0) >= maxSources) throw new UploadError(sourceLimitMessage(maxSources), 403);
    const ins = await user
      .from("data_sources")
      .insert({
        workspace_id: workspaceId,
        spreadsheet_id: args.spreadsheetId ?? `${FILE_SOURCE_PREFIX}${randomUUID()}`,
        sheet_name: args.sheetName.slice(0, 120) || "Sheet1",
        name,
        created_by: userId,
        columns,
      })
      .select("id")
      .single();
    if (ins.error) throw new UploadError(ins.error.code === "23505" ? "Nguồn này đã được kết nối rồi." : ins.error.message, ins.error.code === "23505" ? 409 : 500);
    sourceId = ins.data.id as string;
    created = true;
  }

  try {
    await writeSourceRows(admin, sourceId, table.rows);
    const now = new Date().toISOString();
    const upd = await admin
      .from("data_sources")
      .update({
        columns,
        row_count: table.rows.length,
        last_synced_at: now,
        // Bộ nhớ đệm phía server khoá theo dấu vân tay này: mỗi lần ghi phải ra giá trị mới.
        last_sync_hash: `upload:${randomUUID()}`,
        last_error: null,
        ...(args.replaceId ? { name } : {}),
      })
      .eq("id", sourceId);
    if (upd.error) throw new UploadError(upd.error.message, 500);
    await admin.from("data_sources").update({ data_changed_at: now }).eq("id", sourceId);
    invalidateSourceCache(sourceId);
    await evaluateAlertsAfterChange(sourceId);
  } catch (e) {
    // Lần ghi đầu thất bại: bỏ nguồn rỗng vừa tạo để người dùng thử lại sạch sẽ.
    if (created) await user.from("data_sources").delete().eq("id", sourceId);
    throw e;
  }
  return { sourceId, rowCount: table.rows.length, columns: columns.length, replaced: !created, truncated: table.truncated };
}
