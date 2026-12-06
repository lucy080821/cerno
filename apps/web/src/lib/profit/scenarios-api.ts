"use client";

import { useCallback, useEffect, useState } from "react";
import type { ScenarioSpecT } from "./scenarios";

export interface SavedScenario {
  id: string;
  name: string;
  spec: ScenarioSpecT;
  created_at: string;
}

interface ScenariosData {
  available: boolean;
  editable: boolean;
  scenarios: SavedScenario[];
}

/** Lỗi khi chạm giới hạn gói (`code: plan_limit`), để giao diện hiện hộp thoại nâng cấp. */
export class ScenarioError extends Error {
  constructor(message: string, readonly planLimit: boolean) {
    super(message);
  }
}

/** Danh sách kịch bản đã lưu + thao tác lưu/xoá. Tải lại sau mỗi thay đổi. */
export function useScenarios() {
  const [data, setData] = useState<ScenariosData | null>(null);
  const reload = useCallback(async () => {
    const res = await fetch("/api/profit/scenarios", { cache: "no-store" });
    if (res.ok) setData((await res.json()) as ScenariosData);
  }, []);
  useEffect(() => {
    void reload().catch(() => undefined);
  }, [reload]);

  const save = useCallback(async (name: string, spec: ScenarioSpecT) => {
    const res = await fetch("/api/profit/scenarios", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ name, spec }) });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) throw new ScenarioError(json.error ?? "Không lưu được kịch bản.", json.code === "plan_limit");
    await reload();
  }, [reload]);

  const remove = useCallback(async (id: string) => {
    const res = await fetch(`/api/profit/scenarios?id=${encodeURIComponent(id)}`, { method: "DELETE" });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) throw new ScenarioError(json.error ?? "Không xoá được kịch bản.", false);
    await reload();
  }, [reload]);

  return { data, save, remove, reload };
}
