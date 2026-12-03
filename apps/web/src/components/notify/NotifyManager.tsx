"use client";

import type { VerticalId } from "@/lib/verticals/registry";
import { alertsCopy, reportsCopy } from "@/lib/verticals/notify-copy";
import { Panel } from "@/components/notify/notify-ui";
import { AlertsTab } from "@/components/editor/AlertsTab";
import { ReportsTab } from "@/components/editor/NotifyDialog";
import ui from "./notify-ui.module.css";
import n from "@/components/editor/notify.module.css";
import editor from "@/components/editor/editor.module.css";

/**
 * Cài đặt cảnh báo / báo cáo định kỳ ngay tại trang riêng, THEO CỬA HÀNG: đọc dữ liệu bán hàng đa kênh (doanh thu, lãi, hủy/hoàn, kênh,
 * sản phẩm của các trang lãi), không cần chọn dashboard. Dùng lại đúng hai tab của hộp thoại Thông báo ở editor, với phạm vi `null`
 * (cùng khung giao diện, giới hạn gói và kiểm quyền bằng RLS). Cảnh báo/báo cáo gắn dashboard đã tạo trước đó vẫn chạy và được liệt kê
 * ở bảng đầu trang; muốn sửa chúng thì mở dashboard.
 */
export function NotifyManager({ kind, vertical = null }: { kind: "alerts" | "reports"; vertical?: VerticalId | null }) {
  const copy = kind === "alerts" ? alertsCopy(vertical) : reportsCopy(vertical);
  return (
    <Panel id="manage" title={copy.cardTitle} aside={copy.aside}>
      <div className={`${ui.panelBody} ${n.page}`}>
        <div className={editor.scope}>{kind === "alerts" ? <AlertsTab dashboardId={null} /> : <ReportsTab dashboardId={null} widgets={[]} />}</div>
      </div>
    </Panel>
  );
}
