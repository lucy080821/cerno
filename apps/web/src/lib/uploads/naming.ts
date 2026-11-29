/** Tiền tố `spreadsheet_id` của nguồn tải file bất kỳ (khác `upload:orders` là nguồn đơn hàng đa kênh). Cùng tiền tố `upload:` nên không đồng bộ được. */
export const FILE_SOURCE_PREFIX = "upload:file-";

export const isFileSourceId = (id: string | null | undefined): boolean => !!id && id.startsWith(FILE_SOURCE_PREFIX);

/** Tên nguồn mặc định từ tên file: bỏ đuôi, đổi _ và - thành dấu cách. */
export function nameFromFile(filename: string): string {
  const base = filename.replace(/^.*[\\/]/, "").replace(/\.(xlsx|csv|txt)$/i, "").replace(/[_]+/g, " ").trim();
  return base.slice(0, 120) || "Dữ liệu tải lên";
}

/** Nguồn tải lên mà nội dung được THAY bằng lần tải/lấy mới: file bất kỳ, kênh YouTube... (không gồm nguồn đơn hàng đa kênh, vốn được gộp). */
export const isReplaceableUpload = (id: string | null | undefined): boolean => !!id && id.startsWith("upload:") && id !== "upload:orders";
