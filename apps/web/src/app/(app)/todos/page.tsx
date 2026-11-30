import { redirect } from "next/navigation";
import { headers } from "next/headers";
import { createClient } from "@/lib/supabase/server";
import { TodosView } from "@/components/profit/TodosView";
import { VerticalTodosView } from "@/components/vertical/VerticalTodosView";
import { VERTICAL_TODO_PAGE } from "@/components/vertical/todo-text";
import { isVerticalId } from "@/lib/verticals/registry";
import { AppShell } from "../AppShell";

export const dynamic = "force-dynamic";

/** Việc cần làm theo subdomain: bán hàng dựa trên lãi từng đơn, các subdomain còn lại dựa trên báo cáo đã tải của chính nó. */
export default async function TodosPage() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const h = (await headers()).get("x-vertical");
  const vertical = isVerticalId(h) && h !== "ecom" ? h : null;
  const userName = (user.user_metadata?.full_name as string | undefined) ?? user.email ?? "";
  if (vertical) {
    const copy = VERTICAL_TODO_PAGE[vertical];
    return (
      <AppShell userName={userName} title={copy.title} desc={copy.desc}>
        <VerticalTodosView vertical={vertical} />
      </AppShell>
    );
  }
  return (
    <AppShell userName={userName} title="Việc cần làm" desc="Gợi ý việc nên làm để lãi mỗi đơn cao hơn, sắp xếp theo mức ảnh hưởng.">
      <TodosView />
    </AppShell>
  );
}
