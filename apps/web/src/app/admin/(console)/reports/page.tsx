import { redirect } from "next/navigation";
import { REPORTS } from "@/lib/admin/reports";

export default function ReportsPage() {
  redirect(`/admin/reports/${REPORTS[0]!.id}`);
}
