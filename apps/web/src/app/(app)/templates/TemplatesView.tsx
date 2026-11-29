"use client";

import { useState } from "react";
import type { TemplateEntry } from "@/content/templates";
import type { TemplateSource } from "@/lib/templates/source";
import { TemplateGallery } from "../dashboards/TemplateGallery";
import { TemplateMapDialog } from "../dashboards/TemplateMapDialog";

/** Thư viện mẫu dashboard theo ngành: chọn mẫu → ghép cột với nguồn dữ liệu → tạo dashboard. */
export function TemplatesView({ entries, initialId, sources, apiKey, appId }: { entries: TemplateEntry[]; initialId?: string; sources: TemplateSource[]; apiKey: string; appId: string }) {
  const [picked, setPicked] = useState<TemplateEntry | null>(entries.find((e) => e.template.id === initialId) ?? null);
  return (
    <>
      <TemplateGallery entries={entries} onPick={setPicked} />
      {picked && <TemplateMapDialog entry={picked} sources={sources} apiKey={apiKey} appId={appId} onClose={() => setPicked(null)} />}
    </>
  );
}
