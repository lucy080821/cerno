import "server-only";
import { loadOverview, loadTrial } from "./data";
import { buildAlerts, type AdminAlert } from "@/lib/admin/alerts";
import { trialDaysLeft } from "@/lib/admin/trial";
import { ensureRuntimeConfig } from "@/lib/server/runtime-config";
import type { Overview } from "@/lib/admin/types";

/** Trần Storage của gói Supabase (mặc định gói Free = 1 GB; đặt SUPABASE_STORAGE_CAP_GB khi nâng gói). */
export function storageCapBytes(): number {
  const gb = Number(process.env.SUPABASE_STORAGE_CAP_GB);
  return (Number.isFinite(gb) && gb > 0 ? gb : 1) * 1024 ** 3;
}

export function daysParam(raw: string | string[] | undefined): number {
  const n = Number(Array.isArray(raw) ? raw[0] : raw);
  return n === 7 || n === 90 ? n : 30;
}

export async function overviewWithAlerts(days: number): Promise<{ o: Overview; alerts: AdminAlert[]; trial: string | null } | null> {
  await ensureRuntimeConfig();
  const [o, trial] = await Promise.all([loadOverview(days), loadTrial()]);
  if (!o) return null;
  const alerts = buildAlerts(o, {
    trialDaysLeft: trialDaysLeft(trial),
    storageCapBytes: storageCapBytes(),
    aiBudgetUsd: Number(process.env.AI_MONTHLY_BUDGET_USD) || 0,
  });
  return { o, alerts, trial };
}
