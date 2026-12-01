import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createDemoDashboard } from "./defaults";
import { useChat } from "./chat-store";
import { useEditor } from "./store";

const SRC = "11111111-1111-1111-1111-111111111111";
const ndjson = (events: object[]) => new Response(events.map((e) => JSON.stringify(e)).join("\n") + "\n", { headers: { "content-type": "application/x-ndjson" } });

interface Call { url: string; body: Record<string, unknown> }
let calls: Call[];

function mockNetwork(chatReplies: Response[], toolReply: object = { ok: true, content: '{"findings":[{"title":"Video review hiệu quả"}]}' }) {
  calls = [];
  let i = 0;
  vi.stubGlobal("fetch", vi.fn(async (url: string, init: RequestInit) => {
    const body = JSON.parse(String(init.body ?? "{}"));
    calls.push({ url, body });
    if (url === "/api/ai/insight-tool") return new Response(JSON.stringify(toolReply), { headers: { "content-type": "application/json" } });
    return chatReplies[Math.min(i++, chatReplies.length - 1)]!;
  }));
}

beforeEach(() => {
  const doc = createDemoDashboard();
  useEditor.getState().loadDoc({ ...doc, sources: [{ id: SRC, type: "google_sheets", spreadsheetId: "x", sheetName: "Video", columns: [] }, ...doc.sources] } as typeof doc);
  useChat.getState().clear();
});
afterEach(() => vi.unstubAllGlobals());

const lastText = () => useChat.getState().messages.at(-1)!;

describe("khung chat editor dùng công cụ phân tích kênh", () => {
  it("câu hỏi hợp: xin server gửi công cụ, chạy công cụ qua /api/ai/insight-tool, trả kết quả cho model rồi trả lời", async () => {
    mockNetwork([
      ndjson([{ t: "tool", id: "c1", name: "channel_insights", args: "{}" }]),
      ndjson([{ t: "text", v: "Kênh nên làm thêm video review." }]),
    ]);
    await useChat.getState().send("Tôi nên làm nội dung gì tiếp theo?", () => "ctx");

    const chat = calls.filter((c) => c.url === "/api/chat");
    expect(chat.length).toBe(2);
    expect(chat[0]!.body.insightSources).toEqual([SRC]);
    expect(chat[0]!.body.tools).toBe(false); // không phải lệnh sửa
    expect(chat[0]!.body.charts).toBe(false);

    const tool = calls.find((c) => c.url === "/api/ai/insight-tool")!;
    expect(tool.body).toEqual({ tool: "channel_insights", args: {}, sources: [SRC] });

    // Lượt 2 phải mang kết quả công cụ cho model.
    const msgs = chat[1]!.body.messages as { role: string; content: string }[];
    expect(msgs.at(-1)).toMatchObject({ role: "tool" });
    expect(msgs.at(-1)!.content).toContain("Video review hiệu quả");

    const m = lastText();
    expect(m.content).toContain("video review");
    expect(m.error).toBeUndefined();
    // Công cụ chỉ đọc: không hiện như "thay đổi đã thực hiện" và không có nút Hoàn tác.
    expect(m.actions ?? []).toEqual([]);
    expect(m.undo).toBeUndefined();
  });

  it("câu hỏi không liên quan thì không gửi insightSources (tiết kiệm token)", async () => {
    mockNetwork([ndjson([{ t: "text", v: "Chào bạn." }])]);
    await useChat.getState().send("chào bạn", () => "ctx");
    expect(calls[0]!.body.insightSources).toBeUndefined();
  });

  it("đang ra lệnh sửa/vẽ thì không gửi công cụ phân tích (giữ ngân sách token)", async () => {
    mockNetwork([ndjson([{ t: "text", v: "Xong." }])]);
    await useChat.getState().send("thêm biểu đồ tròn về tiêu đề", () => "ctx");
    expect(calls[0]!.body.insightSources).toBeUndefined();
  });

  it("dashboard chỉ có dữ liệu mẫu (không có nguồn lưu trên server) thì không gửi", async () => {
    const doc = createDemoDashboard();
    useEditor.getState().loadDoc(doc);
    mockNetwork([ndjson([{ t: "text", v: "ok" }])]);
    await useChat.getState().send("nên làm video gì?", () => "ctx");
    expect(calls[0]!.body.insightSources).toBeUndefined();
  });

  it("lỗi từ server công cụ được báo cho model chứ không làm hỏng cuộc trò chuyện", async () => {
    mockNetwork(
      [ndjson([{ t: "tool", id: "c1", name: "video_performance", args: '{"view":"videos"}' }]), ndjson([{ t: "text", v: "Chưa phân tích được." }])],
      { ok: false, content: "LỖI: Nguồn không phải số liệu kênh." },
    );
    await useChat.getState().send("video nào hiệu quả nhất?", () => "ctx");
    const second = (calls.filter((c) => c.url === "/api/chat")[1]!.body.messages as { role: string; content: string }[]).at(-1)!;
    expect(second.content).toContain("LỖI");
    expect(lastText().content).toContain("Chưa phân tích được");
    expect(lastText().error).toBeUndefined();
  });

  it("tham số công cụ hỏng (không phải JSON) thì không gọi server, báo lỗi cho model", async () => {
    mockNetwork([ndjson([{ t: "tool", id: "c1", name: "video_performance", args: "{hỏng" }]), ndjson([{ t: "text", v: "Thử lại." }])]);
    await useChat.getState().send("từ khóa nào hiệu quả?", () => "ctx");
    expect(calls.some((c) => c.url === "/api/ai/insight-tool")).toBe(false);
    const tool = (calls.filter((c) => c.url === "/api/chat")[1]!.body.messages as { role: string; content: string }[]).at(-1)!;
    expect(tool.content).toContain("LỖI");
  });
});
