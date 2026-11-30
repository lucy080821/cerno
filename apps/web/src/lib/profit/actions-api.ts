"use client";

import { useCallback, useEffect, useState } from "react";
import { refreshSidebar } from "@/lib/shell/use-sidebar";
import type { ActionInput, ActionRow } from "./actions";
import type { Metrics, ScenarioProduct } from "./simulate";

/** Phía trình duyệt của "Việc đã làm" và "Thử thay đổi": gọi API, nhớ bản đã tải ở module để chuyển trang không phải chờ. */

export interface ActionsData {
  /** false khi chưa chạy migration 0027. */
  available: boolean;
  editable: boolean;
  actions: ActionRow[];
}

let cache: ActionsData | null = null;

async function readJson(res: Response): Promise<{ error?: string } & Record<string, unknown>> {
  return (await res.json().catch(() => ({}))) as { error?: string } & Record<string, unknown>;
}

export function useActions() {
  const [data, setData] = useState<ActionsData | null>(cache);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(!cache);

  const reload = useCallback(async () => {
    if (!cache) setLoading(true);
    setError("");
    try {
      const res = await fetch("/api/profit/actions", { cache: "no-store" });
      const json = await readJson(res);
      if (!res.ok) setError(json.error ?? "Không tải được việc đã làm.");
      else {
        cache = json as unknown as ActionsData;
        setData(cache);
      }
    } catch {
      setError("Lỗi mạng, thử lại sau.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void reload();
  }, [reload]);

  /** Ghi một việc đã làm; ném `Error` có thông báo tiếng Việt khi thất bại. Làm mới danh sách và huy hiệu thanh bên. */
  const add = useCallback(async (input: ActionInput): Promise<ActionRow> => {
    const res = await fetch("/api/profit/actions", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(input) });
    const json = await readJson(res);
    if (!res.ok) throw new Error(json.error ?? "Không lưu được, thử lại sau.");
    await reload();
    void refreshSidebar();
    return json.action as ActionRow;
  }, [reload]);

  const remove = useCallback(async (id: string): Promise<void> => {
    const res = await fetch(`/api/profit/actions?id=${encodeURIComponent(id)}`, { method: "DELETE" });
    const json = await readJson(res);
    if (!res.ok) throw new Error(json.error ?? "Không xoá được, thử lại sau.");
    await reload();
    void refreshSidebar();
  }, [reload]);

  return { data, error, loading, reload, add, remove };
}

export interface ScenarioBody {
  prices: { key: string; deltaPct: number }[];
  unitCosts: { key: string; unitCost: number }[];
  ads: { channel: string; deltaPct: number }[];
}

export interface ScenarioResponse {
  before: Metrics;
  after: Metrics;
  products: ScenarioProduct[];
}

/** Chạy một kịch bản mô phỏng (chỉ đọc). */
export async function simulateScenario(body: ScenarioBody, signal?: AbortSignal): Promise<ScenarioResponse> {
  const res = await fetch("/api/profit/simulate", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ mode: "scenario", ...body }), signal });
  const json = await readJson(res);
  if (!res.ok) throw new Error(json.error ?? "Không mô phỏng được, thử lại sau.");
  return json as unknown as ScenarioResponse;
}
