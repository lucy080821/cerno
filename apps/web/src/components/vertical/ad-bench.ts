import { create } from "zustand";
import { cleanBench, DEFAULT_AD_BENCH, type AdBench } from "@/lib/verticals/insights";

/**
 * Mức chuẩn do người dùng đặt (tỷ lệ nhấp, tỷ lệ chuyển đổi, biên lãi gộp) cho trang Phân tích chi tiêu: nhớ ở trình duyệt,
 * dùng chung cho thẻ đánh giá và bảng chiến dịch để hai nơi luôn khớp nhau. Mặc định là mức phổ biến (`DEFAULT_AD_BENCH`).
 */
const KEY = "cerno.ad.bench";

interface State {
  bench: AdBench;
  load: () => void;
  set: (patch: Partial<AdBench>) => void;
  reset: () => void;
}

const save = (b: AdBench) => {
  try {
    window.localStorage.setItem(KEY, JSON.stringify(b));
  } catch {
    /* trình duyệt chặn lưu: vẫn dùng được trong phiên này */
  }
};

export const useAdBench = create<State>((set, get) => ({
  bench: DEFAULT_AD_BENCH,
  load: () => {
    try {
      const raw = window.localStorage.getItem(KEY);
      if (raw) set({ bench: cleanBench(JSON.parse(raw) as Partial<AdBench>) });
    } catch {
      /* dữ liệu hỏng: giữ mặc định */
    }
  },
  set: (patch) => {
    const bench = cleanBench({ ...get().bench, ...patch });
    set({ bench });
    save(bench);
  },
  reset: () => {
    set({ bench: DEFAULT_AD_BENCH });
    try {
      window.localStorage.removeItem(KEY);
    } catch {
      /* bỏ qua */
    }
  },
}));
