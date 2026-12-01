import { compact, count, dayText } from "@/components/profit/format";
import type { Insight, InsightTheme, ReportNote, Tile, TileKey } from "@/lib/verticals/insights";

/**
 * Câu chữ của các nhận định (trang Phân tích kênh), soạn từ số liệu trong `params` bằng mẫu cố định để dịch được
 * (bản dịch ở lib/i18n/en/insights.ts, khoá có {0}, {1}... theo thứ tự xuất hiện). `subject` là tên người dùng đặt (video, nền tảng,
 * cụm từ) nên giao diện không dịch phần đó. Mỗi ý là MỘT câu riêng để câu tuỳ chọn không làm vỡ bản dịch.
 */
export interface InsightText {
  title: string;
  detail: string[];
  /** Việc nên thử (một câu, bắt đầu bằng động từ). */
  tryIt: string;
}

const n = (i: Insight, k: string): number => (typeof i.params[k] === "number" ? (i.params[k] as number) : 0);
const s = (i: Insight, k: string): string => String(i.params[k] ?? "");
const has = (i: Insight, k: string): boolean => typeof i.params[k] === "number";
const pc = (x: number): string => Math.round(x * 100).toLocaleString("vi-VN");
const one = (x: number): string => (Math.round(x * 10) / 10).toLocaleString("vi-VN");
const two = (x: number): string => (Math.round(x * 100) / 100).toLocaleString("vi-VN");
const rate = (x: number): string => (Math.round(x * 1000) / 10).toLocaleString("vi-VN");

export const WEEKDAYS = ["Thứ Hai", "Thứ Ba", "Thứ Tư", "Thứ Năm", "Thứ Sáu", "Thứ Bảy", "Chủ nhật"] as const;
export const weekdayName = (d: number): string => WEEKDAYS[((d % 7) + 7) % 7]!;

export const DURATION_LABEL: Record<string, string> = {
  short: "dưới 1 phút",
  "1_4": "1 đến 4 phút",
  "4_10": "4 đến 10 phút",
  "10_20": "10 đến 20 phút",
  "20_plus": "trên 20 phút",
};
export const DURATION_AXIS: Record<string, string> = {
  short: "Dưới 1 phút",
  "1_4": "1–4 phút",
  "4_10": "4–10 phút",
  "10_20": "10–20 phút",
  "20_plus": "Trên 20 phút",
};

export const TITLE_FEATURE_LABEL: Record<string, string> = {
  number: "có chữ số",
  question: "dạng câu hỏi",
  bracket: "có dấu ngoặc",
  caps: "có chữ IN HOA",
  long: "dài từ 60 ký tự",
};

export function insightText(i: Insight): InsightText {
  const who = i.subject ?? "";
  switch (i.kind) {
    case "yt_trend": {
      const ratio = n(i, "ratio");
      if (ratio >= 1.25) {
        return {
          title: "Video gần đây đang được xem nhiều hơn trước",
          detail: [`${count(n(i, "nRecent"))} video gần nhất có trung vị ${compact(n(i, "recent"))} lượt xem, gấp ${one(ratio)} lần ${compact(n(i, "prior"))} của ${count(n(i, "nPrior"))} video trước đó.`, "Chỉ tính video đã đăng từ 3 tuần trở lên."],
          tryIt: "Xem video nào kéo lượt xem lên và làm thêm video cùng kiểu trong 2 tuần tới.",
        };
      }
      if (ratio <= 0.75) {
        return {
          title: "Video gần đây đang được xem ít hơn trước",
          detail: [`${count(n(i, "nRecent"))} video gần nhất có trung vị ${compact(n(i, "recent"))} lượt xem, chỉ bằng ${pc(ratio)}% so với ${compact(n(i, "prior"))} của ${count(n(i, "nPrior"))} video trước đó.`, "Chỉ tính video đã đăng từ 3 tuần trở lên."],
          tryIt: "So tiêu đề, ảnh bìa và chủ đề của các video đang tốt với các video gần đây, rồi thử lại công thức cũ ở video kế tiếp.",
        };
      }
      return {
        title: "Lượt xem video đang ổn định",
        detail: [`Trung vị ${count(n(i, "nRecent"))} video gần nhất là ${compact(n(i, "recent"))} lượt xem, gần bằng ${compact(n(i, "prior"))} của ${count(n(i, "nPrior"))} video trước đó.`],
        tryIt: "Thay đổi một yếu tố (tiêu đề hoặc độ dài) ở video tới để xem có vượt được mức này không.",
      };
    }
    case "yt_hit":
      return {
        title: `"${who}" được xem gấp ${one(n(i, "index"))} lần bình thường`,
        detail: [`${compact(n(i, "views"))} lượt xem, trong khi video bình thường của kênh khoảng ${compact(n(i, "base"))}.`, `Video đăng cách đây ${count(n(i, "daysAgo"))} ngày.`],
        tryIt: "Làm phần tiếp theo hoặc video cùng chủ đề, giữ cách đặt tiêu đề và ảnh bìa tương tự.",
      };
    case "yt_concentration":
      return {
        title: "Phần lớn lượt xem đến từ rất ít video",
        detail: [`${count(n(i, "topN"))} video hàng đầu (trong ${count(n(i, "n"))} video năm qua) chiếm ${pc(n(i, "share"))}% tổng lượt xem.`],
        tryIt: "Tìm điểm chung của các video này rồi làm thêm, thay vì chờ một video trúng tiếp theo.",
      };
    case "yt_duration":
      return {
        title: `Video dài ${DURATION_LABEL[s(i, "bucket")] ?? ""} đang hiệu quả nhất`,
        detail: [`Trung vị ${compact(n(i, "median"))} lượt xem (${count(n(i, "n"))} video), gấp ${one(n(i, "ratio"))} lần ${compact(n(i, "restMedian"))} của các video có độ dài khác.`, `Nhóm này chiếm ${pc(n(i, "share"))}% số video bạn đã đăng.`],
        tryIt: n(i, "share") < 0.3 ? "Đăng thêm video ở độ dài này trong tháng tới." : "Giữ độ dài này làm chuẩn và thử thêm chủ đề mới.",
      };
    case "yt_weekday":
      return {
        title: `Video đăng vào ${weekdayName(n(i, "weekday"))} có lượt xem cao nhất`,
        detail: [`Trung vị ${compact(n(i, "median"))} lượt xem (${count(n(i, "n"))} video), cao gấp ${one(n(i, "ratio"))} lần ${compact(n(i, "restMedian"))} của các ngày khác.`, "Mẫu còn nhỏ nên coi đây là gợi ý để thử, chưa phải quy luật."],
        tryIt: `Thử đăng video kế tiếp vào ${weekdayName(n(i, "weekday"))} rồi so lại sau 4 đến 5 video.`,
      };
    case "yt_cadence":
      return s(i, "dir") === "down"
        ? {
            title: "Bạn đang đăng ít video hơn trước",
            detail: [`${count(n(i, "last90"))} video trong 90 ngày qua, so với ${count(n(i, "prev90"))} video của 90 ngày trước đó.`],
            tryIt: "Đặt lịch đăng cố định (ví dụ mỗi tuần một video) để khán giả quen nhịp.",
          }
        : {
            title: "Bạn đang đăng nhiều video hơn trước",
            detail: [`${count(n(i, "last90"))} video trong 90 ngày qua, so với ${count(n(i, "prev90"))} video của 90 ngày trước đó.`],
            tryIt: "Theo dõi xem lượt xem mỗi video có giữ được không; nếu giảm thì ưu tiên chất lượng hơn số lượng.",
          };
    case "yt_gap":
      return {
        title: "Có một khoảng nghỉ dài giữa các video",
        detail: [`Từ ${dayText(s(i, "from"))} đến ${dayText(s(i, "to"))} kênh không đăng gì trong ${count(n(i, "gap"))} ngày, trong khi thường cách nhau khoảng ${one(n(i, "median"))} ngày.`],
        tryIt: "Chuẩn bị sẵn vài video dự phòng để không đứt nhịp khi bận.",
      };
    case "yt_engaged":
      return {
        title: `"${who}" được tương tác nhiều nhất`,
        detail: [`Cứ 100 lượt xem có ${rate(n(i, "er")) } lượt thích và bình luận, so với ${rate(n(i, "medianEr"))} ở video bình thường của kênh.`],
        tryIt: "Học cách mở đầu và lời kêu gọi bình luận ở video này để dùng cho các video khác.",
      };
    case "yt_low_engagement":
      return {
        title: `"${who}" nhiều lượt xem nhưng ít tương tác`,
        detail: [`${compact(n(i, "views"))} lượt xem (gấp ${one(n(i, "index"))} lần bình thường) nhưng cứ 100 lượt xem chỉ có ${rate(n(i, "er"))} lượt thích và bình luận, so với ${rate(n(i, "medianEr"))} của kênh.`, "Có thể video thu hút người lướt qua hơn là khán giả quay lại."],
        tryIt: "Thêm lời kêu gọi bình luận và đặt một câu hỏi ở cuối các video loại này.",
      };
    case "yt_subs":
      return {
        title: `"${who}" kéo người đăng ký tốt nhất`,
        detail: [`${one(n(i, "perK"))} người đăng ký mới trên mỗi 1.000 lượt xem, so với ${one(n(i, "medianPerK"))} ở video bình thường của kênh.`],
        tryIt: "Làm thêm nội dung cùng chủ đề và nhắc đăng ký đúng chỗ như video này.",
      };
    case "yt_title": {
      const label = TITLE_FEATURE_LABEL[s(i, "feature")] ?? "";
      const ratio = n(i, "ratio");
      const stats = `${count(n(i, "nWith"))} video có kiểu tiêu đề này có trung vị ${compact(n(i, "withMedian"))} lượt xem, so với ${compact(n(i, "withoutMedian"))} của ${count(n(i, "nWithout"))} video còn lại.`;
      return ratio >= 1
        ? { title: `Tiêu đề ${label} thường được xem nhiều hơn`, detail: [stats, `Cao gấp ${one(ratio)} lần.`], tryIt: "Dùng kiểu tiêu đề này cho 3 video kế tiếp rồi so kết quả." }
        : { title: `Tiêu đề ${label} thường được xem ít hơn`, detail: [stats, `Chỉ bằng ${pc(ratio)}%.`], tryIt: "Thử bỏ kiểu tiêu đề này ở video kế tiếp để so sánh." };
    }
    case "yt_topic": {
      const ratio = n(i, "ratio");
      const stats = `${count(n(i, "n"))} video có từ này trong tiêu đề có trung vị ${compact(n(i, "withMedian"))} lượt xem, so với ${compact(n(i, "withoutMedian"))} của các video còn lại.`;
      return ratio >= 1
        ? { title: `Chủ đề "${who}" đang hiệu quả`, detail: [stats, `Cao gấp ${one(ratio)} lần.`], tryIt: "Làm thêm video về chủ đề này, hoặc kết hợp nó với một chủ đề khác." }
        : { title: `Video có "${who}" được xem ít hơn`, detail: [stats, `Chỉ bằng ${pc(ratio)}%.`], tryIt: "Thử góc nhìn hoặc cách đặt tiêu đề mới cho chủ đề này, hoặc giảm tần suất." };
    }
    case "yt_weak":
      return {
        title: `${count(n(i, "weak"))} trong ${count(n(i, "n"))} video gần đây thấp hơn hẳn mức cũ`,
        detail: [`Các video này có dưới 40% lượt xem so với trung vị ${compact(n(i, "histMedian"))} của video cũ.`, "Video mới có ít thời gian tích lũy lượt xem hơn, nên hãy xem lại sau vài tuần."],
        tryIt: "Xem danh sách bên dưới: chủ đề, tiêu đề hay ảnh bìa có gì khác với nhóm đang tốt?",
      };
    case "so_trend": {
      const dir = s(i, "dir");
      const reach = `${count(n(i, "days"))} ngày qua đạt ${compact(n(i, "reach"))} lượt tiếp cận, kỳ trước ${compact(n(i, "prevReach"))}.`;
      const er = `Tỷ lệ tương tác ${rate(n(i, "er"))}%, kỳ trước ${rate(n(i, "prevEr"))}%.`;
      if (dir === "up") return { title: `Tiếp cận của ${who} tăng ${pc(n(i, "pct"))}%`, detail: [reach, er], tryIt: "Xem những bài nào kéo tiếp cận lên và đăng thêm cùng dạng." };
      if (dir === "down") return { title: `Tiếp cận của ${who} giảm ${pc(-n(i, "pct"))}%`, detail: [reach, er], tryIt: "Kiểm tra tần suất đăng và dạng nội dung có thay đổi không; thử lại dạng bài từng tốt." };
      if (dir === "er_down") return { title: `Tỷ lệ tương tác của ${who} đang giảm`, detail: [er, reach], tryIt: "Thêm câu hỏi hoặc lời kêu gọi bình luận vào bài và thử dạng nội dung gần gũi hơn." };
      if (dir === "er_up") return { title: `Tỷ lệ tương tác của ${who} đang tăng`, detail: [er, reach], tryIt: "Xem bài nào được tương tác nhiều và làm thêm dạng đó." };
      return { title: `${who} đang ổn định`, detail: [reach, er], tryIt: "Thử một dạng nội dung mới ở một vài bài để tìm cách tăng thêm." };
    }
    case "so_growth": {
      const net = n(i, "net");
      const week = has(i, "prevNet") ? `Khoảng ${one(n(i, "perWeek"))} người mỗi tuần trong ${count(n(i, "days"))} ngày qua, kỳ trước ${count(n(i, "prevNet"))} người.` : `Khoảng ${one(n(i, "perWeek"))} người mỗi tuần trong ${count(n(i, "days"))} ngày qua.`;
      const per = has(i, "perPost") ? `Trung bình ${one(n(i, "perPost"))} người theo dõi mới trên mỗi bài đăng.` : "";
      return net > 0
        ? { title: `${who} có thêm ${count(net)} người theo dõi`, detail: [week, per].filter(Boolean), tryIt: "Xem những bài nào kéo người theo dõi mới và làm thêm dạng đó." }
        : { title: `${who} đang mất ${count(Math.abs(net))} người theo dõi`, detail: [week, per].filter(Boolean), tryIt: "Xem lại các bài đăng gần đây (đăng quá dày, nội dung lệch chủ đề) và kiểm tra tài khoản có bị spam không." };
    }
    case "so_compare":
      return {
        title: `${s(i, "best")} có tương tác tốt hơn ${s(i, "worst")} gấp ${one(n(i, "ratio"))} lần`,
        detail: [`Tỷ lệ tương tác ${rate(n(i, "bestEr"))}% ở ${s(i, "best")} so với ${rate(n(i, "worstEr"))}% ở ${s(i, "worst")} (${count(n(i, "days"))} ngày qua).`],
        tryIt: `Đưa dạng nội dung đang hiệu quả ở ${s(i, "best")} sang ${s(i, "worst")}, hoặc dồn thêm thời gian cho ${s(i, "best")}.`,
      };
    case "so_reach_per_post":
      return {
        title: `Mỗi bài trên ${s(i, "best")} tiếp cận nhiều hơn ${s(i, "worst")} gấp ${one(n(i, "ratio"))} lần`,
        detail: [`Trung bình ${compact(n(i, "bestRpp"))} lượt tiếp cận mỗi bài ở ${s(i, "best")}, so với ${compact(n(i, "worstRpp"))} ở ${s(i, "worst")}.`, `${s(i, "worst")} đang chiếm ${pc(n(i, "worstPostShare"))}% số bài đăng.`, "Tiếp cận mỗi bài còn phụ thuộc vào số người theo dõi sẵn có của từng nền tảng."],
        tryIt: `Cân nhắc dồn bớt công sức từ ${s(i, "worst")} sang ${s(i, "best")}, hoặc đổi cách làm bài ở ${s(i, "worst")}.`,
      };
    case "so_weekday": {
      const detail = [`Trung vị ${compact(n(i, "median"))} lượt tiếp cận mỗi ngày, cao gấp ${one(n(i, "ratio"))} lần ${compact(n(i, "restMedian"))} của các ngày còn lại.`];
      const mismatch = has(i, "topPostWeekday") && n(i, "topPostWeekday") !== n(i, "weekday");
      if (mismatch) detail.push(`Bạn đăng nhiều bài nhất vào ${weekdayName(n(i, "topPostWeekday"))}.`);
      detail.push("Tiếp cận trong ngày còn chịu ảnh hưởng của bài đăng những ngày trước.");
      return {
        title: `${weekdayName(n(i, "weekday"))} là ngày tiếp cận cao nhất`,
        detail,
        tryIt: mismatch ? `Dời một phần bài đăng sang ${weekdayName(n(i, "weekday"))} (hoặc ngày liền trước) và theo dõi 4 tuần.` : "Giữ lịch đăng hiện tại vì đây là ngày đáng đầu tư nhất.",
      };
    }
    case "so_posting":
      return n(i, "r") >= 0.5
        ? {
            title: "Tuần đăng nhiều bài thường có tiếp cận cao hơn",
            detail: [`Qua ${count(n(i, "weeks"))} tuần, tuần đăng trên ${one(n(i, "medianPosts"))} bài đạt trung bình ${compact(n(i, "highAvg"))} lượt tiếp cận, so với ${compact(n(i, "lowAvg"))} ở các tuần còn lại.`, `Hệ số tương quan giữa số bài và tiếp cận là ${two(n(i, "r"))}.`],
            tryIt: "Đặt mức tối thiểu số bài mỗi tuần và giữ đều.",
          }
        : {
            title: "Số bài đăng không quyết định tiếp cận",
            detail: [`Qua ${count(n(i, "weeks"))} tuần, số bài mỗi tuần gần như không liên quan tới tiếp cận (hệ số tương quan ${two(n(i, "r"))}).`],
            tryIt: "Dồn sức làm bài chất lượng thay vì đăng thêm thật nhiều.",
          };
    case "so_spike":
      return {
        title: `Tiếp cận tăng vọt vào ngày ${dayText(s(i, "date"))}`,
        detail: [`${compact(n(i, "reach"))} lượt tiếp cận, gấp ${one(n(i, "ratio"))} lần ngày bình thường (${compact(n(i, "normal"))}).`, ...(s(i, "platform") ? [`Chủ yếu đến từ ${s(i, "platform")}.`] : [])],
        tryIt: "Xem bài đăng ngày đó (và 1 đến 2 ngày trước) rồi làm thêm bài cùng dạng.",
      };
  }
}

/** Câu hỏi gửi cho Hỏi AI khi người dùng muốn đào sâu một nhận định. */
export const askAboutInsight = (i: Insight): string => `Hãy phân tích sâu hơn nhận định này và gợi ý cách thử: ${insightText(i).title}`;

export const THEME_TITLE: Record<InsightTheme, string> = {
  trend: "Xu hướng",
  content: "Nội dung nào hiệu quả",
  timing: "Thời điểm và nhịp đăng",
  engagement: "Tương tác và người đăng ký",
  platform: "So sánh nền tảng",
};
export const THEME_ORDER: InsightTheme[] = ["trend", "content", "timing", "engagement", "platform"];

export const TILE_LABEL: Record<TileKey, string> = {
  yt_videos: "Số video",
  yt_videos90: "Video đăng 90 ngày qua",
  yt_median_views: "Lượt xem trung vị (10 video gần nhất)",
  yt_er: "Tỷ lệ tương tác trung vị",
  yt_total_views: "Tổng lượt xem",
  so_reach: "Tiếp cận",
  so_engagement: "Tương tác",
  so_er: "Tỷ lệ tương tác",
  so_followers: "Người theo dõi mới",
  so_posts: "Số bài đăng",
};

/** Giá trị và ghi chú so kỳ của một thẻ số liệu: mỗi phần ghi chú là một câu ngắn riêng (để dịch từng phần). */
export function tileView(t: Tile): { value: string; parts: string[]; tone?: "pos" | "neg" } {
  const fmt = (x: number | null | undefined) => (x === null || x === undefined ? "—" : t.ratio ? `${rate(x)}%` : compact(x));
  const value = fmt(t.value);
  const parts: string[] = t.days ? [`${count(t.days)} ngày qua`] : [];
  if (t.prev === null || t.prev === undefined || t.value === null) return { value, parts };
  if (t.ratio) {
    const diff = (t.value - t.prev) * 100;
    parts.push(`${diff > 0 ? "+" : diff < 0 ? "-" : ""}${one(Math.abs(diff))} điểm % so với kỳ trước`);
    return { value, parts, tone: diff > 0.05 ? "pos" : diff < -0.05 ? "neg" : undefined };
  }
  if (t.prev === 0) {
    parts.push(`Kỳ trước ${fmt(t.prev)}`);
    return { value, parts };
  }
  const change = t.value / t.prev - 1;
  parts.push(`${change > 0 ? "+" : change < 0 ? "-" : ""}${pc(Math.abs(change))}% so với kỳ trước`);
  return { value, parts, tone: change > 0.005 ? "pos" : change < -0.005 ? "neg" : undefined };
}

export function noteText(note: ReportNote): string {
  const p = note.params;
  switch (note.kind) {
    case "few_videos":
      return `Mới có ${count(p.videos ?? 0)} video (${count(p.mature ?? 0)} video đã đăng từ 3 tuần trở lên). Cần ít nhất ${count(p.need ?? 0)} video để so sánh đáng tin; nhận định sẽ đầy đủ hơn khi kênh có thêm video.`;
    case "short_data":
      return `Dữ liệu mới có ${count(p.days ?? 0)} ngày. Cần ít nhất ${count(p.need ?? 0)} ngày để so sánh kỳ này với kỳ trước.`;
    case "no_posts":
      return "File chưa có cột Số bài đăng nên chưa phân tích được nhịp đăng và tiếp cận mỗi bài. Thêm cột này để có thêm nhận định.";
  }
}
