import { NextResponse, type NextRequest } from "next/server";
import { getTemplateEntry } from "@/content/templates";
import { sampleCsv, sampleFilename, sampleXlsx } from "@/lib/samples/template-sample";

export const runtime = "nodejs";

/**
 * Tải file mẫu (xlsx mặc định, `?format=csv` cho CSV) của một mẫu dashboard: đúng tên cột của mẫu + dòng ví dụ + sheet hướng dẫn.
 * Công khai (không đăng nhập) và chỉ gồm số bịa của mẫu, nên cho trình duyệt/CDN nhớ một giờ.
 */
export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const entry = getTemplateEntry(id);
  if (!entry) return NextResponse.json({ error: "Không có mẫu này" }, { status: 404 });
  const csv = request.nextUrl.searchParams.get("format") === "csv";
  const t = entry.template;
  const body = csv ? sampleCsv(t) : sampleXlsx(t);
  return new NextResponse(Buffer.from(body), {
    headers: {
      "content-type": csv ? "text/csv; charset=utf-8" : "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "content-disposition": `attachment; filename="${sampleFilename(t, csv ? "csv" : "xlsx")}"`,
      "cache-control": "public, max-age=3600",
      "x-content-type-options": "nosniff",
    },
  });
}
