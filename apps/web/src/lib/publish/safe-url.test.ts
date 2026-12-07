import { describe, expect, it } from "vitest";
import { assertPublicUrl, isPrivateIp, normalizeBaseUrl } from "./safe-url";

describe("chống SSRF cho địa chỉ AI tự host", () => {
  it("nhận ra IP nội bộ", () => {
    for (const ip of ["127.0.0.1", "10.1.2.3", "172.16.0.1", "192.168.1.1", "169.254.169.254", "0.0.0.0", "::1", "fd00::1", "fe80::1", "::ffff:127.0.0.1", "100.64.0.1"]) expect(isPrivateIp(ip), ip).toBe(true);
    for (const ip of ["8.8.8.8", "1.1.1.1", "2606:4700::1111"]) expect(isPrivateIp(ip), ip).toBe(false);
  });
  it("chỉ https, bỏ /chat/completions và dấu / cuối", () => {
    expect(normalizeBaseUrl("https://ai.example.com/v1/chat/completions")).toBe("https://ai.example.com/v1");
    expect(() => normalizeBaseUrl("http://ai.example.com/v1")).toThrow();
    expect(() => normalizeBaseUrl("https://u:p@ai.example.com")).toThrow();
  });
  it("chặn tên miền trỏ vào mạng nội bộ, localhost và IP nội bộ viết thẳng", async () => {
    const lookup = async (h: string) => (h === "evil.example.com" ? ["10.0.0.5"] : ["93.184.216.34"]);
    await expect(assertPublicUrl("https://evil.example.com/v1", lookup)).rejects.toThrow();
    await expect(assertPublicUrl("https://localhost/v1", lookup)).rejects.toThrow();
    await expect(assertPublicUrl("https://169.254.169.254/v1", lookup)).rejects.toThrow();
    await expect(assertPublicUrl("https://ai.example.com/v1", lookup)).resolves.toBeInstanceOf(URL);
    await expect(assertPublicUrl("https://nx.example.com/v1", async () => [])).rejects.toThrow();
  });
});
