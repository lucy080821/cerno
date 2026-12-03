import { compact, count, dayText } from "@/components/profit/format";
import { breakEvenRoas, goodRoas, type AdBench, type Insight, type InsightTheme, type ReportNote, type Tile, type TileKey, type Verdict, type VerdictReason } from "@/lib/verticals/insights";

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

/** Số tiền: "7,5 triệu đồng". */
const mo = (x: number): string => `${compact(Math.round(x))} đồng`;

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

    // ----- Quảng cáo -----
    case "ad_waste": {
      const detail = [`Trong ${count(n(i, "days"))} ngày qua, ${count(n(i, "n"))} chiến dịch tiêu tiền mà không ra kết quả hoặc thu về ít hơn chi.`];
      detail.push(s(i, "kind1") === "no_result" ? `Lớn nhất: ${s(i, "name1")} đã chi ${mo(n(i, "loss1"))} mà không có chuyển đổi nào.` : `Lớn nhất: ${s(i, "name1")} đang lỗ ${mo(n(i, "loss1"))} (thu về ít hơn số đã chi).`);
      if (s(i, "name2")) detail.push(s(i, "kind2") === "no_result" ? `Tiếp theo: ${s(i, "name2")} đã chi ${mo(n(i, "loss2"))} mà không có chuyển đổi nào.` : `Tiếp theo: ${s(i, "name2")} đang lỗ ${mo(n(i, "loss2"))} (thu về ít hơn số đã chi).`);
      return { title: `${mo(n(i, "loss"))} chi quảng cáo chưa mang lại kết quả (${pc(n(i, "share"))}% tổng chi)`, detail, tryIt: "Tạm dừng hoặc giảm ngân sách các chiến dịch này, rồi dồn sang chiến dịch đang có lãi." };
    }
    case "ad_reallocate":
      return {
        title: `Chuyển bớt ngân sách sang "${s(i, "best")}" có thể thu thêm khoảng ${mo(n(i, "gain"))}`,
        detail: [
          `"${s(i, "best")}" thu về ${two(n(i, "bestRoas"))} đồng trên mỗi đồng chi, còn "${s(i, "worst")}" chỉ ${two(n(i, "worstRoas"))} (trung bình cả tài khoản ${two(n(i, "overallRoas"))}).`,
          `Chuyển 20% chi của "${s(i, "worst")}" (khoảng ${mo(n(i, "move"))} mỗi ${count(n(i, "days"))} ngày) sang "${s(i, "best")}".`,
          "Ước tính này giả định hiệu quả của chiến dịch tốt chỉ còn một nửa khi tăng ngân sách; thực tế có thể thấp hơn hoặc cao hơn.",
        ],
        tryIt: "Thử chuyển 10 đến 20% trước, theo dõi 1 đến 2 tuần rồi mới chuyển thêm.",
      };
    case "ad_platform": {
      const roas = s(i, "metric") === "roas";
      return {
        title: `${s(i, "best")} đang hiệu quả hơn ${s(i, "worst")} gấp ${one(n(i, "ratio"))} lần`,
        detail: [
          roas
            ? `Mỗi đồng chi trên ${s(i, "best")} thu về ${two(n(i, "bestVal"))} đồng, trên ${s(i, "worst")} chỉ ${two(n(i, "worstVal"))} đồng (${count(n(i, "days"))} ngày qua).`
            : `Chi phí mỗi chuyển đổi là ${mo(n(i, "bestVal"))} trên ${s(i, "best")}, so với ${mo(n(i, "worstVal"))} trên ${s(i, "worst")} (${count(n(i, "days"))} ngày qua).`,
          `${s(i, "worst")} đang chiếm ${pc(n(i, "worstShare"))}% tổng chi.`,
        ],
        tryIt: `Cân nhắc dồn ngân sách từ ${s(i, "worst")} sang ${s(i, "best")}, hoặc xem lại cách làm quảng cáo ở ${s(i, "worst")}.`,
      };
    }
    case "ad_trend": {
      const dir = s(i, "dir");
      const roas = s(i, "metric") === "roas";
      const spendLine = n(i, "spendPct") >= 0 ? `Chi ${count(n(i, "days"))} ngày qua là ${mo(n(i, "spend"))}, tăng ${pc(n(i, "spendPct"))}% so với ${mo(n(i, "prevSpend"))} của kỳ trước.` : `Chi ${count(n(i, "days"))} ngày qua là ${mo(n(i, "spend"))}, giảm ${pc(-n(i, "spendPct"))}% so với ${mo(n(i, "prevSpend"))} của kỳ trước.`;
      const detail = [spendLine, roas ? `Mỗi đồng chi thu về ${two(n(i, "eff"))} đồng, kỳ trước ${two(n(i, "prevEff"))} đồng.` : `Chi phí mỗi chuyển đổi ${mo(n(i, "eff"))}, kỳ trước ${mo(n(i, "prevEff"))}.`];
      if (has(i, "lost") && n(i, "lost") > 0) detail.push(`Nếu giữ được hiệu quả của kỳ trước, doanh thu có thể cao hơn khoảng ${mo(n(i, "lost"))}.`);
      if (dir === "eff_up") return { title: "Hiệu quả quảng cáo đang tốt lên", detail, tryIt: "Tăng ngân sách dần (10 đến 20% mỗi lần) ở những nơi đang hiệu quả và theo dõi xem kết quả có giữ được không." };
      return { title: dir === "spend_up_eff_down" ? "Chi nhiều hơn nhưng hiệu quả giảm" : "Hiệu quả quảng cáo đang giảm", detail, tryIt: "Tìm chiến dịch hoặc nền tảng kéo hiệu quả xuống ở bảng bên dưới và giảm chi ở đó trước." };
    }
    case "ad_fatigue":
      return {
        title: `Quảng cáo "${who}" có dấu hiệu bị nhàm`,
        detail: [`Tỷ lệ nhấp giảm từ ${rate(n(i, "prevCtr"))}% xuống ${rate(n(i, "ctr"))}% (${count(n(i, "days"))} ngày qua so với kỳ trước), trong khi vẫn chi ${mo(n(i, "spend"))}.`],
        tryIt: "Thay mẫu quảng cáo (hình, tiêu đề) hoặc đổi nhóm đối tượng rồi theo dõi lại tỷ lệ nhấp.",
      };
    case "ad_weekday":
      return {
        title: `${weekdayName(n(i, "weekday"))} là ngày quảng cáo hiệu quả nhất`,
        detail: [
          s(i, "metric") === "roas"
            ? `Trung vị mỗi đồng chi thu về ${two(n(i, "eff"))} đồng, cao gấp ${one(n(i, "ratio"))} lần ${two(n(i, "restEff"))} của các ngày còn lại.`
            : `Trung vị ${two(n(i, "eff"))} chuyển đổi trên mỗi triệu đồng chi, cao gấp ${one(n(i, "ratio"))} lần ${two(n(i, "restEff"))} của các ngày còn lại.`,
          `Ngày này đang chiếm ${pc(n(i, "spendShare"))}% tổng chi.`,
        ],
        tryIt: `Tăng ngân sách vào ${weekdayName(n(i, "weekday"))} và giảm ở các ngày yếu hơn, rồi theo dõi 4 tuần.`,
      };

    // ----- Website -----
    case "web_trend": {
      const dir = s(i, "dir");
      const traffic = n(i, "pct") >= 0 ? `${count(n(i, "days"))} ngày qua có ${count(n(i, "sessions"))} lượt truy cập, tăng ${pc(n(i, "pct"))}% so với ${count(n(i, "prevSessions"))} của kỳ trước.` : `${count(n(i, "days"))} ngày qua có ${count(n(i, "sessions"))} lượt truy cập, giảm ${pc(-n(i, "pct"))}% so với ${count(n(i, "prevSessions"))} của kỳ trước.`;
      const conv = `Chuyển đổi ${count(n(i, "conv"))} (kỳ trước ${count(n(i, "prevConv"))}); tỷ lệ chuyển đổi ${rate(n(i, "cr"))}%, kỳ trước ${rate(n(i, "prevCr"))}%.`;
      const lost = has(i, "lostConv") && n(i, "lostConv") > 0 ? [`Với tỷ lệ chuyển đổi của kỳ trước, lẽ ra có thêm khoảng ${count(n(i, "lostConv"))} chuyển đổi.`] : [];
      if (dir === "up") return { title: `Lượt truy cập tăng ${pc(n(i, "pct"))}%`, detail: [traffic], tryIt: "Xem nguồn nào kéo tăng ở bảng bên dưới và làm thêm nội dung hoặc chiến dịch cùng kiểu." };
      if (dir === "down") return { title: `Lượt truy cập giảm ${pc(-n(i, "pct"))}%`, detail: [traffic, ...lost], tryIt: "Xem nguồn nào giảm nhiều nhất ở bảng bên dưới và kiểm tra chiến dịch hoặc thứ hạng tìm kiếm của nguồn đó." };
      if (dir === "conv_down") return { title: "Chuyển đổi giảm mạnh", detail: [conv, traffic, ...lost], tryIt: "Kiểm tra form, nút mua hàng và trang thanh toán có lỗi không, rồi xem nguồn nào chuyển đổi kém đi." };
      return { title: "Truy cập tăng nhưng chuyển đổi không tăng theo", detail: [traffic, conv, ...lost], tryIt: "Xem nguồn nào đang kéo truy cập tăng ở bảng bên dưới, rồi kiểm tra trang đích và nội dung của nguồn đó." };
    }
    case "web_source_best": {
      const rev = s(i, "valueType") === "revenue";
      const per = rev ? mo(n(i, "per100")) : one(n(i, "per100"));
      const avg = rev ? mo(n(i, "overallPer100")) : one(n(i, "overallPer100"));
      return {
        title: rev ? `Khách từ "${who}" mang về doanh thu gấp ${one(n(i, "ratio"))} lần trung bình` : `Khách từ "${who}" chuyển đổi tốt gấp ${one(n(i, "ratio"))} lần trung bình`,
        detail: [
          rev ? `Mỗi 100 lượt truy cập từ ${who} mang về ${per}, so với ${avg} trung bình.` : `Mỗi 100 lượt truy cập từ ${who} có ${per} chuyển đổi, so với ${avg} trung bình.`,
          `Nguồn này mới chiếm ${pc(n(i, "share"))}% lượt truy cập (${count(n(i, "sessions"))} lượt trong ${count(n(i, "days"))} ngày).`,
          rev ? `Tăng 20% lượt truy cập từ nguồn này có thể thêm khoảng ${mo(n(i, "gain"))} doanh thu (đã tính hiệu quả giảm một nửa khi mở rộng).` : `Tăng 20% lượt truy cập từ nguồn này có thể thêm khoảng ${count(n(i, "gain"))} chuyển đổi (đã tính hiệu quả giảm một nửa khi mở rộng).`,
        ],
        tryIt: `Dồn thêm công sức hoặc ngân sách cho ${who}, tăng dần 20% mỗi lần và đo lại.`,
      };
    }
    case "web_source_weak": {
      const rev = s(i, "valueType") === "revenue";
      return {
        title: `"${who}" chiếm ${pc(n(i, "share"))}% lượt truy cập nhưng rất ít chuyển đổi`,
        detail: [
          rev ? `Mỗi 100 lượt truy cập từ ${who} chỉ mang về ${mo(n(i, "per100"))}, so với ${mo(n(i, "overallPer100"))} trung bình.` : `Mỗi 100 lượt truy cập từ ${who} chỉ có ${one(n(i, "per100"))} chuyển đổi, so với ${one(n(i, "overallPer100"))} trung bình.`,
          rev ? `Nếu bằng mức trung bình, có thể thêm tối đa khoảng ${mo(n(i, "gap"))} doanh thu trong ${count(n(i, "days"))} ngày.` : `Nếu bằng mức trung bình, có thể thêm tối đa khoảng ${count(n(i, "gap"))} chuyển đổi trong ${count(n(i, "days"))} ngày.`,
        ],
        tryIt: "Xem lại trang đích và nội dung dẫn khách từ nguồn này, hoặc chuyển bớt công sức sang nguồn chuyển đổi tốt hơn.",
      };
    }
    case "web_page_leak":
      return {
        title: `Trang "${who}" đang để mất nhiều khách`,
        detail: [`${count(n(i, "sessions"))} lượt truy cập trong ${count(n(i, "days"))} ngày, ${pc(n(i, "bounce"))}% thoát ngay, so với ${pc(n(i, "overallBounce"))}% trung bình các trang.`, `Khoảng ${count(n(i, "leak"))} lượt khách rời đi nhiều hơn mức bình thường.`],
        tryIt: "Kiểm tra tốc độ tải, phần đầu trang và xem nội dung có khớp với điều khách đã bấm vào hay không.",
      };
    case "web_page_best":
      return {
        title: `Trang "${who}" chuyển đổi tốt nhưng ít người vào`,
        detail: [`Tỷ lệ chuyển đổi ${rate(n(i, "cr"))}%, gấp ${one(n(i, "ratio"))} lần mức trung bình ${rate(n(i, "overallCr"))}%.`, `Trang này mới chiếm ${pc(n(i, "share"))}% lượt truy cập.`],
        tryIt: "Dẫn thêm khách vào trang này từ trang chủ, bài viết và quảng cáo.",
      };
    case "web_weekday":
      return {
        title: s(i, "metric") === "conv" ? `${weekdayName(n(i, "weekday"))} là ngày có nhiều chuyển đổi nhất` : `${weekdayName(n(i, "weekday"))} là ngày có nhiều lượt truy cập nhất`,
        detail: [`Trung vị ${one(n(i, "median"))} mỗi ngày, cao gấp ${one(n(i, "ratio"))} lần ${one(n(i, "restMedian"))} của các ngày còn lại.`],
        tryIt: "Đặt bài viết, email hoặc khuyến mãi vào đúng ngày này để tận dụng.",
      };

    // ----- Search Console -----
    case "seo_trend": {
      if (s(i, "dir") === "up") return { title: `Lượt nhấp từ Google tăng ${pc(n(i, "pct"))}%`, detail: [`${count(n(i, "clicks"))} lượt nhấp trong ${count(n(i, "days"))} ngày qua, so với ${count(n(i, "prevClicks"))} của kỳ trước.`], tryIt: "Xem từ khoá nào đang kéo tăng ở bảng bên dưới và viết thêm nội dung cùng chủ đề." };
      const cause = s(i, "cause");
      const detail = [`${count(n(i, "clicks"))} lượt nhấp trong ${count(n(i, "days"))} ngày qua, so với ${count(n(i, "prevClicks"))} của kỳ trước (mất khoảng ${count(n(i, "lost"))}).`];
      if (cause === "impressions") detail.push("Nguyên nhân chính: lượt hiển thị giảm (từ khoá tụt hạng hoặc nhu cầu tìm kiếm giảm).");
      else if (cause === "ctr") detail.push(`Nguyên nhân chính: tỷ lệ nhấp giảm từ ${rate(n(i, "prevCtr"))}% xuống ${rate(n(i, "ctr"))}% (tiêu đề, mô tả hoặc kết quả khác chen lên trên).`);
      else if (cause === "both") detail.push("Cả lượt hiển thị và tỷ lệ nhấp đều giảm.");
      return {
        title: `Lượt nhấp từ Google giảm ${pc(-n(i, "pct"))}%`,
        detail,
        tryIt: cause === "ctr" ? "Viết lại tiêu đề và mô tả cho các từ khoá có nhiều lượt hiển thị." : "Xem các từ khoá đang mất lượt nhấp để biết trang nào cần cập nhật nội dung.",
      };
    }
    case "seo_quickwins": {
      const detail = [`Đây là các từ khoá đang ở vị trí 7 đến 20 mà có nhiều lượt hiển thị trong ${count(n(i, "days"))} ngày qua.`, `Lớn nhất: "${s(i, "name1")}" (vị trí ${one(n(i, "pos1"))}) có thể thêm khoảng ${count(n(i, "gain1"))} lượt nhấp mỗi tháng.`];
      if (s(i, "name2")) detail.push(`Tiếp theo: "${s(i, "name2")}" (vị trí ${one(n(i, "pos2"))}), khoảng ${count(n(i, "gain2"))} lượt nhấp mỗi tháng.`);
      detail.push("Ước tính theo tỷ lệ nhấp phổ biến ở từng vị trí; kết quả thực tế phụ thuộc vào đối thủ và loại từ khoá.");
      return { title: `Đẩy ${count(n(i, "n"))} từ khoá lên top 5 có thể thêm khoảng ${count(n(i, "total"))} lượt nhấp mỗi tháng`, detail, tryIt: "Thêm nội dung chuyên sâu, đưa từ khoá vào tiêu đề và liên kết nội bộ tới trang đang xếp hạng cho các từ khoá này." };
    }
    case "seo_ctr_gap": {
      const detail = [`Tỷ lệ nhấp của các từ khoá này thấp hơn nhiều so với mức thường thấy ở cùng vị trí.`, `Lớn nhất: "${s(i, "name1")}" (vị trí ${one(n(i, "pos1"))}, tỷ lệ nhấp ${rate(n(i, "ctr1"))}%) có thể thêm khoảng ${count(n(i, "gain1"))} lượt nhấp mỗi tháng.`];
      if (s(i, "name2")) detail.push(`Tiếp theo: "${s(i, "name2")}" (vị trí ${one(n(i, "pos2"))}), khoảng ${count(n(i, "gain2"))} lượt nhấp mỗi tháng.`);
      detail.push(`Tổng cộng có thể thêm khoảng ${count(n(i, "total"))} lượt nhấp mỗi tháng nếu cải thiện tiêu đề và mô tả.`);
      return { title: `${count(n(i, "n"))} từ khoá đã ở trang 1 nhưng ít người bấm`, detail, tryIt: "Viết lại tiêu đề và mô tả cho các trang này: nêu rõ lợi ích, con số hoặc trả lời đúng câu hỏi của người tìm kiếm." };
    }
    case "seo_decline": {
      const detail = [`Lớn nhất: "${s(i, "name1")}" từ ${count(n(i, "prev1"))} xuống ${count(n(i, "now1"))} lượt nhấp (${count(n(i, "days"))} ngày qua so với kỳ trước).`];
      if (s(i, "name2")) detail.push(`Tiếp theo: "${s(i, "name2")}" từ ${count(n(i, "prev2"))} xuống ${count(n(i, "now2"))} lượt nhấp.`);
      return { title: `${count(n(i, "n"))} từ khoá đang mất lượt nhấp, tổng cộng khoảng ${count(n(i, "lost"))} lượt`, detail, tryIt: "Mở các trang đang xếp hạng cho từ khoá này, cập nhật nội dung và kiểm tra có đối thủ mới vượt lên không." };
    }
    case "seo_concentration":
      return {
        title: "Hơn một nửa lượt nhấp đến từ 3 từ khoá",
        detail: [`3 từ khoá hàng đầu chiếm ${pc(n(i, "share"))}% lượt nhấp (trong ${count(n(i, "n"))} từ khoá), lớn nhất là "${s(i, "name1")}".`],
        tryIt: "Viết thêm nội dung cho các từ khoá liên quan để không phụ thuộc vào vài từ khoá.",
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
  money: "Tiền thất thoát và cơ hội",
  growth: "Cơ hội khác",
};
export const THEME_ORDER: InsightTheme[] = ["money", "trend", "content", "growth", "timing", "engagement", "platform"];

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
  ad_spend: "Chi phí quảng cáo",
  ad_revenue: "Doanh thu từ quảng cáo",
  ad_roas: "Thu về trên mỗi đồng chi",
  ad_cpa: "Chi phí mỗi chuyển đổi",
  ad_ctr: "Tỷ lệ nhấp",
  ad_cvr: "Tỷ lệ chuyển đổi",
  web_sessions: "Lượt truy cập",
  web_conversions: "Chuyển đổi",
  web_cr: "Tỷ lệ chuyển đổi",
  web_revenue: "Doanh thu",
  web_bounce: "Tỷ lệ thoát",
  seo_clicks: "Lượt nhấp từ Google",
  seo_impressions: "Lượt hiển thị",
  seo_ctr: "Tỷ lệ nhấp",
  seo_position: "Vị trí trung bình",
};

const MONEY_TILES = new Set<TileKey>(["ad_spend", "ad_revenue", "ad_cpa", "web_revenue"]);

/** Giá trị và ghi chú so kỳ của một thẻ số liệu: mỗi phần ghi chú là một câu ngắn riêng (để dịch từng phần). */
export function tileView(t: Tile): { value: string; parts: string[]; tone?: "pos" | "neg" } {
  const fmt = (x: number | null | undefined) => {
    if (x === null || x === undefined) return "—";
    if (t.ratio) return `${rate(x)}%`;
    if (t.multiple) return `${two(x)}×`;
    if (t.decimal) return one(x);
    return MONEY_TILES.has(t.key) ? mo(x) : compact(x);
  };
  const value = fmt(t.value);
  const parts: string[] = t.days ? [`${count(t.days)} ngày qua`] : [];
  if (t.prev === null || t.prev === undefined || t.value === null) return { value, parts };
  const good = (up: boolean): "pos" | "neg" => (up !== !!t.lowerIsBetter ? "pos" : "neg");
  if (t.ratio) {
    const diff = (t.value - t.prev) * 100;
    parts.push(`${diff > 0 ? "+" : diff < 0 ? "-" : ""}${one(Math.abs(diff))} điểm % so với kỳ trước`);
    return { value, parts, tone: Math.abs(diff) > 0.05 ? good(diff > 0) : undefined };
  }
  if (t.prev === 0) {
    parts.push(`Kỳ trước ${fmt(t.prev)}`);
    return { value, parts };
  }
  const change = t.value / t.prev - 1;
  parts.push(`${change > 0 ? "+" : change < 0 ? "-" : ""}${pc(Math.abs(change))}% so với kỳ trước`);
  return { value, parts, tone: Math.abs(change) > 0.005 ? good(change > 0) : undefined };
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
    case "no_revenue":
      return "File chưa có cột Doanh thu từ quảng cáo nên chưa tính được mỗi đồng chi thu về bao nhiêu và chưa gợi ý được dồn ngân sách. Thêm cột này để có thêm nhận định.";
    case "no_conversions":
      return "File chưa có cột chuyển đổi nên chưa đánh giá được kết quả thật của số tiền đã chi hoặc lượt truy cập. Thêm cột này để có thêm nhận định.";
    case "no_position":
      return "File chưa có cột Vị trí trung bình nên chưa tìm được từ khoá gần top và từ khoá có tỷ lệ nhấp thấp. Thêm cột này để có thêm nhận định.";
  }
}

/** Nhãn kết luận hiệu quả quảng cáo. */
export const VERDICT_LABEL: Record<Verdict, string> = {
  good: "Có hiệu quả",
  ok: "Tạm ổn",
  bad: "Không hiệu quả",
  unsure: "Chưa đủ dữ liệu",
};

/** Một câu giải thích kết luận, kèm số liệu so với mức chuẩn. Mỗi nhánh là MỘT câu riêng để dịch được. */
export function verdictLine(x: { spend: number; revenue: number | null; cvr: number | null }, reason: VerdictReason, bench: AdBench): string {
  const roas = x.revenue !== null && x.spend > 0 ? x.revenue / x.spend : 0;
  switch (reason) {
    case "roas_good":
      return `Mỗi đồng chi thu về ${two(roas)} đồng, vượt mức hiệu quả ${two(goodRoas(bench))} đồng (hòa vốn ${two(breakEvenRoas(bench))} đồng).`;
    case "roas_ok":
      return `Mỗi đồng chi thu về ${two(roas)} đồng, trên mức hòa vốn ${two(breakEvenRoas(bench))} đồng nhưng chưa đạt mức hiệu quả ${two(goodRoas(bench))} đồng: có lãi mỏng.`;
    case "roas_low":
      return `Mỗi đồng chi chỉ thu về ${two(roas)} đồng, dưới mức hòa vốn ${two(breakEvenRoas(bench))} đồng: quảng cáo đang làm shop lỗ.`;
    case "no_result":
      return `Đã chi ${mo(x.spend)} mà chưa có doanh thu hay chuyển đổi nào.`;
    case "cvr_good":
      return `Tỷ lệ chuyển đổi ${rate(x.cvr ?? 0)}%, đạt mức chuẩn ${rate(bench.cvr)}%.`;
    case "cvr_ok":
      return `Tỷ lệ chuyển đổi ${rate(x.cvr ?? 0)}%, thấp hơn mức chuẩn ${rate(bench.cvr)}% nhưng chưa quá yếu.`;
    case "cvr_low":
      return `Tỷ lệ chuyển đổi chỉ ${rate(x.cvr ?? 0)}%, thấp hơn nhiều so với mức chuẩn ${rate(bench.cvr)}%.`;
    case "small":
      return "Chi quá ít trong kỳ này nên chưa đủ để kết luận.";
    case "no_data":
      return "Thiếu cột doanh thu hoặc chuyển đổi nên chưa kết luận được.";
  }
}
