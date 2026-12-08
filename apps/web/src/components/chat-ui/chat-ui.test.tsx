import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { ActionRow } from "./ActionRow";
import { AnalysisPanel, ProgressCard } from "./AnalysisPanel";
import { ChipsRow } from "./ChipsRow";

describe("thành phần chat dùng chung", () => {
  it("hàng chip: mỗi gợi ý một nút, tôn trọng giới hạn", () => {
    const html = renderToStaticMarkup(<ChipsRow items={["a", "b", "c"]} max={2} onPick={() => {}} />);
    expect(html).toContain(">a<");
    expect(html).toContain(">b<");
    expect(html).not.toContain(">c<");
    expect(renderToStaticMarkup(<ChipsRow items={[]} onPick={() => {}} />)).toBe("");
  });
  it("hàng hành động có nhãn truy cập", () => {
    const html = renderToStaticMarkup(<ActionRow items={[{ icon: "copy", label: "Sao chép", onClick: () => {} }]} />);
    expect(html).toContain('aria-label="Sao chép"');
  });
  it("thẻ tiến trình: đang chạy hiện số bước, xong hiện n/n", () => {
    expect(renderToStaticMarkup(<ProgressCard steps={["a", "b"]} busy />)).toContain(">2<");
    const done = renderToStaticMarkup(<ProgressCard steps={["a", "b", "c"]} busy={false} />);
    expect(done).toContain("3/3");
    expect(done).toContain("Phân tích hoàn tất");
    expect(renderToStaticMarkup(<ProgressCard steps={[]} busy={false} />)).toBe("");
  });
  it("bảng Phân tích liệt kê các bước", () => {
    const html = renderToStaticMarkup(<AnalysisPanel steps={["Đang tính doanh thu"]} busy />);
    expect(html).toContain("Đang tính doanh thu");
  });
});
