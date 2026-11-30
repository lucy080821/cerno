import { headers } from "next/headers";
import { AiChat } from "@/components/ai/AiChat";
import { isVerticalId } from "@/lib/verticals/registry";
import { AppShell } from "../AppShell";
import { requirePageUser } from "../page-user";

export const dynamic = "force-dynamic";

/** Hỏi AI: trò chuyện với AI về số liệu, chọn nguồn dữ liệu ngay ở khung nhập, có lịch sử các cuộc trò chuyện. Nội dung theo subdomain đang dùng. */
export default async function AiPage() {
  const { name } = await requirePageUser();
  const h = (await headers()).get("x-vertical");
  return (
    <AppShell userName={name} title="Hỏi AI" bare>
      <AiChat vertical={isVerticalId(h) ? h : null} />
    </AppShell>
  );
}
