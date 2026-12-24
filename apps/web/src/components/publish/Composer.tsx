"use client";

import { timeKind } from "@/lib/publish/media-settings";
import { CarouselStory } from "./CarouselStory";
import { CaptionEditor } from "./CaptionEditor";
import { PlatformIcon } from "./PlatformIcon";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  LIMITS,
  LINKEDIN_VISIBILITY,
  PLATFORM_LABEL,
  platformLabel,
  platformsFor,
  BETA_LOCKED,
  BETA_LOCK_NOTE,
  STATUS_LABEL,
  splitPostError,
  isPlatformScheduled,
  postStatusLabel,
  TIKTOK_PRIVACY_LABEL,
  YT_CATEGORIES,
  coverOf,
  isEditable,
  isoToVnLocal,
  readinessErrors,
  contentIssues,
  hashtagLimit,
  composeCaption,
  vnLocalToIso,
  vnDay,
  type AccountItem,
  type MediaKind,
  type Platform,
  type PostCover,
  type PostDraft,
  type PostItem,
  type TiktokPrivacy,
  type VideoItem,
  IG_VIDEO_MAX_SEC,
  IG_VIDEO_MIN_SEC,
  postFormat,
} from "@/lib/publish/types";
import { YT_TAGS_MAX, ytTagsUsed } from "@/lib/publish/yt-extras";
import type { CreatorInfo } from "@/lib/publish/publishers/tiktok";
import { useDialog } from "@/components/ui/DialogProvider";
import { Spinner } from "@/components/Spinner";
import { useLang } from "@/lib/i18n/store";
import { analyzeVideo, fetchSavedVideo } from "@/lib/publish/analyze-client";
import { analyzeImage } from "@/lib/publish/image-upload";
import { hasEnoughInfo, hasPlaceholder } from "@/lib/publish/placeholder";
import { previewRatio } from "@/lib/publish/library";
import { ApiError, api, type DraftCaptions, type VideoAnalysis, type YoutubeInfo } from "./api";
import { CoverPicker } from "./CoverPicker";
import { ReviewBar } from "./ReviewBar";
import type { ReviewInfo } from "@/lib/publish/review";
import { ScheduleCalendar } from "./ScheduleCalendar";
import { MIN_CHAPTER_VIDEO_SEC, withChapters } from "@/lib/publish/chapters";
import { MAX_AUDIO_SECONDS } from "@/lib/publish/transcript";
import { YoutubeFunnel } from "./YoutubeFunnel";
import { useAnalysisSettings } from "./use-analysis-settings";
import s from "./publish.module.css";

export interface Draft {
  enabled: boolean;
  connectionId: string | null;
  title: string;
  caption: string;
  hashtags: string;
  options: Record<string, unknown>;
  consent: boolean;
  time: string;
}

const TT_COMMERCIAL_HINT = "Bạn cần cho biết nội dung quảng bá cho chính bạn, cho bên thứ ba, hay cả hai.";

const emptyDraft = (p: Platform, accounts: AccountItem[]): Draft => ({
  enabled: true,
  connectionId: accounts.find((a) => a.platform === p && a.status === "active")?.id ?? null,
  title: "",
  caption: "",
  hashtags: "",
  options:
    p === "youtube"
      ? { privacy: "public", categoryId: "22", madeForKids: false, tags: [] }
      : p === "tiktok"
        ? { disable_comment: true, disable_duet: true, disable_stitch: true, brand_content_toggle: false, brand_organic_toggle: false }
        : p === "linkedin"
          ? { visibility: "PUBLIC" }
          : {},
  consent: false,
  time: "",
});

/** Ghép caption AI vào bản nháp. `onlyEmpty`: chỉ điền ô còn trống (soạn sẵn từ lời thoại không được đè chữ người dùng đã gõ). */
export function mergeCaptions(
  d: Record<Platform, Draft>,
  c: DraftCaptions,
  canWrite: (p: Platform) => boolean,
  onlyEmpty: boolean,
  defaultTitle = "",
): Record<Platform, Draft> {
  const n = { ...d };
  const yt = c.youtube;
  if (yt && canWrite("youtube")) {
    // Tiêu đề YouTube được điền sẵn bằng TÊN FILE video: coi như còn trống. Mỗi ô xét riêng, để ô người dùng đã gõ không làm mất cả bản nháp.
    const cur = n.youtube;
    const titleEmpty = !cur.title.trim() || cur.title === defaultTitle;
    const curTags = Array.isArray(cur.options.tags) ? (cur.options.tags as unknown[]) : [];
    n.youtube = {
      ...cur,
      title: !onlyEmpty || titleEmpty ? yt.title || cur.title : cur.title,
      caption: !onlyEmpty || !cur.caption.trim() ? yt.description || cur.caption : cur.caption,
      options: { ...cur.options, tags: !onlyEmpty || !curTags.length ? yt.tags : curTags },
    };
  }
  if (c.tiktok && canWrite("tiktok") && (!onlyEmpty || !n.tiktok.caption)) n.tiktok = { ...n.tiktok, caption: c.tiktok.caption };
  if (c.facebook && canWrite("facebook") && (!onlyEmpty || !n.facebook.caption)) n.facebook = { ...n.facebook, caption: c.facebook.caption };
  if (c.instagram && canWrite("instagram") && (!onlyEmpty || !n.instagram.caption)) n.instagram = { ...n.instagram, caption: c.instagram.caption };
  if (c.linkedin && canWrite("linkedin") && (!onlyEmpty || !n.linkedin.caption)) n.linkedin = { ...n.linkedin, caption: c.linkedin.caption };
  return n;
}

const parseTags = (t: string) => t.split(/[\s,]+/).map((x) => x.replace(/^#+/, "").trim()).filter(Boolean);
const defaultTime = () => isoToVnLocal(Date.now() + 60 * 60_000).slice(0, 14) + "00";

/**
 * Màn soạn bài cho MỘT video: xem trước video, 3 tab Facebook / YouTube / TikTok (bật/tắt, tài khoản, caption riêng, tuỳ chọn riêng),
 * AI viết caption, giờ chung hoặc riêng, "Đăng ngay" hoặc "Lên lịch". Tab TikTok làm đủ yêu cầu của TikTok (tên + avatar tài khoản,
 * tự chọn quyền xem, tuỳ chọn bình luận/duet/stitch, khai báo nội dung thương mại, câu đồng ý).
 */
export function Composer({
  video,
  accounts,
  onClose,
  onSaved,
  onGoTab,
}: {
  video: VideoItem;
  accounts: AccountItem[];
  onClose: () => void;
  onSaved: () => Promise<void>;
  onGoTab: (t: "accounts" | "ai") => void;
}) {
  const dialog = useDialog();
  const kind: MediaKind = video.kind ?? "video";
  /** Tỉ lệ khung xem trước: theo kích thước đã lưu, rồi chỉnh lại theo kích thước thật khi trình duyệt đọc xong file (video cũ chưa lưu kích thước). */
  const [ratio, setRatio] = useState(() => previewRatio(video.width, video.height));
  const fitRatio = (w: number, h: number) => { if (w && h) setRatio(previewRatio(w, h)); };
  const isImage = kind === "image";
  /** Khung xem trước theo đúng tỉ lệ gốc, cao tối đa ~48% màn hình (rộng tối đa bằng cột) để dọc hay ngang đều không làm vỡ giao diện. */
  const frame = { width: `min(100%, calc(min(48vh, 400px) * ${ratio}))`, aspectRatio: ratio, maxHeight: "none", margin: "0 auto", display: "block" } as const;
  /** Nền tảng nhận loại nội dung này (ảnh: không có YouTube). */
  const plats = platformsFor(kind);
  /** Nhãn theo dạng thật sẽ đăng: video ngắn → Reels/Shorts, video dài → video thường (tự nhận diện từ thời lượng + khung hình). */
  const label = (p: Platform) => platformLabel(p, kind, video);
  const lang = useLang((st) => st.lang);
  const [url, setUrl] = useState<string | null>(null);
  const [posts, setPosts] = useState<PostItem[] | null>(null);
  const [drafts, setDrafts] = useState<Record<Platform, Draft>>(() => ({
    facebook: emptyDraft("facebook", accounts),
    youtube: { ...emptyDraft("youtube", accounts), title: video.title.slice(0, LIMITS.youtubeTitle) },
    tiktok: emptyDraft("tiktok", accounts),
    instagram: emptyDraft("instagram", accounts),
    linkedin: emptyDraft("linkedin", accounts),
  }));
  const [active, setActive] = useState<Platform>("facebook");
  const [sameTime, setSameTime] = useState(true);
  const [time, setTime] = useState(defaultTime());
  /** Lần gửi khách duyệt gần nhất. */
  const [review, setReview] = useState<ReviewInfo | null>(null);
  const loadReview = () => api.review(video.id).then((r) => setReview(r.review)).catch(() => undefined);
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ text: string; tone: "ok" | "err" | "warn" } | null>(null);
  const [creator, setCreator] = useState<CreatorInfo | { error: string } | null>(null);
  const [aiNote, setAiNote] = useState(video.note);
  const [aiOpen, setAiOpen] = useState(false);
  const [tone, setTone] = useState("");
  /** Ảnh bìa dùng chung mọi nền tảng (lưu vào options.cover của từng bài). undefined = chưa đọc xong bài cũ. */
  const [cover, setCover] = useState<PostCover | null | undefined>(undefined);
  /** Kết quả AI đọc video (lời thoại, caption soạn sẵn, hook) và việc đã tự điền chưa. */
  const analysisSettings = useAnalysisSettings();
  const [analysis, setAnalysis] = useState<VideoAnalysis | null>(null);
  const [hooks, setHooks] = useState<string[]>([]);
  const hasTranscript = analysis?.status === "done" && (!!analysis.transcript || !!analysis.visual);
  const [prefilled, setPrefilled] = useState(false);
  /** Video đã có bản in phụ đề chưa (để cho chọn đăng bản đó). */
  const [hasSubtitled, setHasSubtitled] = useState(false);
  const prefilledRef = useRef(false);
  /** Link xem của ảnh bìa đã chọn (để hiện như khung đầu của video ở phần xem trước). */
  const [coverSrc, setCoverSrc] = useState<{ path: string; url: string } | null>(null);
  const coverPath = cover?.path;
  useEffect(() => {
    if (!coverPath) return;
    let live = true;
    api
      .coverUrl(coverPath)
      .then((r) => live && r.url && setCoverSrc({ path: coverPath, url: r.url }))
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [coverPath]);
  const poster = coverPath && coverSrc?.path === coverPath ? coverSrc.url : undefined;
  // Chưa có ảnh bìa (hoặc chỉ có thời điểm khung hình): tua tới khung đó để không hiện màn đen ở 0:00.
  const previewAt = Math.max(0.1, (cover?.timeMs ?? 100) / 1000);

  useEffect(() => {
    api
      .videoUrl(video.id)
      .then((r) => {
        setUrl(r.url);
        setHasSubtitled(!!r.subtitled);
        if (r.analysis) setAnalysis(r.analysis);
      })
      .catch(() => setUrl(null));
    void loadReview();
    api
      .posts({ video: video.id })
      .then((r) => {
        setPosts(r.posts);
        setDrafts((d) => {
          const next = { ...d };
          for (const p of r.posts) {
            if (p.status === "canceled") continue;
            next[p.platform] = {
              enabled: true,
              connectionId: p.connectionId,
              title: p.title,
              caption: p.caption,
              hashtags: p.hashtags.map((h) => `#${h}`).join(" "),
              options: { ...next[p.platform].options, ...p.options },
              consent: !!p.consentAt,
              time: p.scheduledAt ? isoToVnLocal(p.scheduledAt) : "",
            };
          }
          return next;
        });
        setCover(r.posts.map((p) => coverOf(p.options)).find(Boolean) ?? null);
        const sched = r.posts.find((p) => ["scheduled", "draft"].includes(p.status) && p.scheduledAt);
        if (sched?.scheduledAt) setTime(isoToVnLocal(sched.scheduledAt));
      })
      .catch(() => {
        setPosts([]);
        setCover(null);
      });
  }, [video.id, video.note]);

  const tiktokConn = drafts.tiktok.connectionId;
  useEffect(() => {
    setCreator(null);
    if (!tiktokConn || !drafts.tiktok.enabled) return;
    api
      .creator(tiktokConn)
      .then((r) => {
        setCreator(r.creator);
        setDrafts((d) => ({ ...d, tiktok: { ...d.tiktok, options: { ...d.tiktok.options, username: r.creator.username ?? undefined } } }));
      })
      .catch((e) => setCreator({ error: e instanceof ApiError ? e.message : "Không đọc được thông tin TikTok." }));
  }, [tiktokConn, drafts.tiktok.enabled]);

  const postOf = (p: Platform) => posts?.find((x) => x.platform === p) ?? null;
  const locked = (p: Platform) => {
    const post = postOf(p);
    return BETA_LOCKED.includes(p) || (!!post && !isEditable(post.status));
  };
  const upd = (p: Platform, patch: Partial<Draft>) => setDrafts((d) => ({ ...d, [p]: { ...d[p], ...patch } }));
  const opt = (p: Platform, patch: Record<string, unknown>) => setDrafts((d) => ({ ...d, [p]: { ...d[p], options: { ...d[p].options, ...patch } } }));

  const live = plats.filter((p) => drafts[p].enabled && !locked(p));

  // Soạn sẵn từ lời thoại: khi đã biết bài cũ (posts) VÀ có bản nháp AI, điền các ô còn trống của nền tảng chưa có bài. Chỉ làm một lần.
  useEffect(() => {
    const c = analysis?.draft;
    if (!c || posts === null || prefilledRef.current) return;
    prefilledRef.current = true;
    // Bản nháp cũ do AI trả khuôn mẫu "[...]" (không có gì để đọc): bỏ, không điền vào ô soạn.
    const texts = [c.youtube?.title, c.youtube?.description, c.tiktok?.caption, c.facebook?.caption, c.linkedin?.caption, ...(c.hooks ?? [])];
    if (texts.some((t) => t && hasPlaceholder(t))) return;
    setHooks(c.hooks ?? []);
    const canWrite = (p: Platform) => !posts.some((x) => x.platform === p && x.status !== "canceled");
    const had = plats.some((p) => canWrite(p));
    if (had) {
      setDrafts((d) => mergeCaptions(d, c, canWrite, true, video.title.slice(0, LIMITS.youtubeTitle)));
      setPrefilled(true);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [analysis, posts]);

  function build(p: Platform, schedule: string | null): PostDraft {
    const d = drafts[p];
    const { cover: _old, useSubtitled: _sub, ...rest } = d.options;
    void _old;
    const media = isImage ? rest : { ...rest, ...(d.options.useSubtitled === true ? { useSubtitled: true } : {}) };
    // Tiêu đề: YouTube bắt buộc; bài ảnh TikTok có ô tiêu đề riêng (không bắt buộc).
    const title = p === "youtube" ? d.title.slice(0, LIMITS.youtubeTitle) : p === "tiktok" && isImage ? d.title.slice(0, LIMITS.tiktokPhotoTitle) : "";
    return {
      platform: p,
      connectionId: d.connectionId,
      title,
      caption: d.caption,
      hashtags: parseTags(d.hashtags),
      options: cover && !isImage ? { ...media, cover } : media,
      scheduledAt: schedule,
      consent: d.consent,
    };
  }

  const problems = useMemo(() => {
    const out: string[] = [];
    for (const p of live) for (const e of readinessErrors(build(p, null), kind)) out.push(`${label(p)}: ${e}`);
    if (live.includes("tiktok") && creator && "privacyOptions" in creator) {
      const o = drafts.tiktok.options;
      if (o.privacy_level && !creator.privacyOptions.includes(o.privacy_level as TiktokPrivacy)) out.push("TikTok: quyền xem đã chọn không còn hợp lệ");
      if (!isImage && creator.maxDurationSec && video.durationSec && video.durationSec > creator.maxDurationSec) out.push(`TikTok: video dài hơn ${creator.maxDurationSec} giây cho phép`);
      if (o.__commercial === true && !o.brand_content_toggle && !o.brand_organic_toggle) out.push("TikTok: chọn loại nội dung thương mại");
    }
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [drafts, live.join(","), creator, video.durationSec, cover]);

  /** LinkedIn không có làm mới quyền: giờ đăng sau hạn quyền thì bài sẽ lỗi, nhắc kết nối lại trước. */
  const liAccount = accounts.find((a) => a.id === drafts.linkedin.connectionId);
  const liAt = vnLocalToIso(sameTime ? time : drafts.linkedin.time || time);
  const liExpiring = live.includes("linkedin") && !!liAccount?.reconnectBy && !!liAt && Date.parse(liAt) >= Date.parse(liAccount.reconnectBy);

  /** TikTok yêu cầu khoá nút đăng khi đã bật khai báo thương mại mà chưa chọn loại. */
  const tto = drafts.tiktok.options;
  const commercialMissing = live.includes("tiktok") && tto.__commercial === true && !tto.brand_content_toggle && !tto.brand_organic_toggle;

  async function save(mode: "draft" | "schedule" | "now" | "review") {
    setMsg(null);
    if (live.length === 0) {
      setMsg({ text: "Hãy bật ít nhất một nền tảng.", tone: "err" });
      return;
    }
    if (mode !== "draft" && problems.length) {
      setMsg({ text: problems.join(". "), tone: "err" });
      return;
    }
    const at = (p: Platform) => (mode === "draft" ? null : mode === "now" ? null : vnLocalToIso(sameTime ? time : drafts[p].time));
    if ((mode === "schedule" || mode === "review") && live.some((p) => !at(p))) {
      setMsg({ text: "Chọn giờ đăng.", tone: "err" });
      return;
    }
    if ((mode === "schedule" || mode === "now") && review && review.state !== "revoked") {
      const go = await dialog.confirm({
        title: review.state === "approved" ? "Lưu lại bài khách đã duyệt?" : "Khách chưa duyệt bài này",
        message: review.state === "approved" ? "Nếu bạn vừa sửa nội dung thì bản này chưa được khách xem. Muốn khách duyệt lại, hãy bật Chia sẻ xem trước." : "Bài sẽ được đăng mà không chờ khách duyệt, và link đã gửi khách sẽ không dùng được nữa.",
        confirmText: "Vẫn tiếp tục",
      });
      if (!go) return;
    }
    if (mode === "review" && live.some((p) => postOf(p)?.status === "scheduled")) {
      const go = await dialog.confirm({ title: "Giữ bài lại chờ khách duyệt?", message: "Bài đang có lịch đăng. Bật chia sẻ thì bài sẽ không tự đăng cho tới khi khách bấm Duyệt.", confirmText: "Bật chia sẻ" });
      if (!go) return;
    }
    if (mode === "now") {
      const ok = await dialog.confirm({
        title: `Đăng ngay lên ${live.length} nền tảng?`,
        message: isImage
          ? `Ảnh sẽ được gửi lên ${live.map(label).join(", ")} ngay bây giờ.`
          : `Video sẽ được gửi lên ${live.map(label).join(", ")} ngay bây giờ. Việc tải lên và xử lý có thể mất vài phút.`,
        confirmText: "Đăng ngay",
      });
      if (!ok) return;
    }
    setBusy(mode);
    try {
      if (mode === "review") {
        const { review: sent } = await api.sendReview({ videoId: video.id, posts: live.map((p) => build(p, at(p))) });
        setReview(sent);
        setPosts((await api.posts({ video: video.id })).posts);
        await onSaved();
        return;
      }
      const r = await api.savePosts({ videoId: video.id, posts: live.map((p) => build(p, mode === "now" ? null : at(p))), now: mode === "now" });
      setPosts(r.posts);
      await onSaved();
      void loadReview();
      if (mode === "now") {
        const mine = r.posts.filter((p) => live.includes(p.platform));
        const failed = mine.filter((p) => p.status === "failed");
        if (!mine.length) void dialog.alert({ title: "Bài đang được xử lý", message: "Đã gửi nhưng chưa đọc được kết quả. Xem ở tab Trạng thái và số liệu." });
        else
          void dialog.alert({
            tone: failed.length ? "error" : "success",
            title: failed.length
              ? failed.length === mine.length ? "Đăng bài không thành công" : "Một số nền tảng không đăng được"
              : mine.every((p) => p.status === "published") ? "Đăng bài thành công" : "Đã gửi bài thành công",
            message: mine.map((p) => (
              <ResultLine key={p.id} name={label(p.platform)} text={p.status === "failed" ? p.lastError ?? STATUS_LABEL.failed : STATUS_LABEL[p.status]} note={p.status === "failed" ? null : p.notice} />
            )),
          });
      } else if (mode === "draft") setMsg({ text: "Đã lưu nháp.", tone: "ok" });
      else {
        // Lên lịch: YouTube/Facebook đã được tải lên và hẹn giờ ngay trên nền tảng (nếu được); còn lại Cerno tự đăng lúc tới giờ.
        const mine = r.posts.filter((p) => live.includes(p.platform));
        const native = mine.filter(isPlatformScheduled);
        const byCerno = mine.filter((p) => p.status === "scheduled" && !isPlatformScheduled(p) && !p.notice);
        const parts = [
          native.length ? `Đã hẹn giờ ngay trên ${native.map((p) => label(p.platform)).join(", ")}: bài đã hiện trong lịch của nền tảng.` : "",
          byCerno.length ? `${byCerno.map((p) => label(p.platform)).join(", ")}: Cerno sẽ tự đăng đúng giờ (thường lệch dưới 1 phút).` : "",
          ...mine.filter((p) => p.notice && !isPlatformScheduled(p)).map((p) => p.notice!),
        ].filter(Boolean);
        void dialog.alert({ tone: "success", title: "Đã lên lịch thành công", message: parts.map((t) => <ResultLine key={t} text={t} />) });
      }
    } catch (e) {
      // Tải lên lâu quá thì cổng/proxy cắt kết nối (502/504, không có JSON) dù máy chủ vẫn chạy tiếp và hẹn xong: đọc lại trạng thái thay vì báo lỗi.
      if (e instanceof ApiError && [0, 502, 503, 504].includes(e.status) && (mode === "schedule" || mode === "now")) {
        const r = await api.posts({ video: video.id }).catch(() => null);
        if (r) setPosts(r.posts);
        await onSaved();
        void dialog.alert({ title: "Bài đang được xử lý", message: "Máy chủ đang tải video lên nền tảng nên phản hồi chậm. Xem trạng thái ở tab Trạng thái và số liệu." });
      } else
        void dialog.alert({
          tone: "error",
          title: mode === "now" ? "Đăng bài không thành công" : mode === "schedule" ? "Lên lịch không thành công" : mode === "review" ? "Chưa tạo được link xem trước" : "Lưu nháp không thành công",
          message: <ResultLine text={e instanceof ApiError ? e.message : "Không lưu được."} />,
        });
    } finally {
      setBusy(null);
    }
  }

  async function ai() {
    setMsg(null);
    // Cần lời thoại, hình ảnh AI đã xem hoặc mô tả của người dùng. Thiếu cả ba thì dẫn tới bước xem và nghe video thay vì để AI điền khuôn mẫu.
    if (!hasTranscript && !hasEnoughInfo({ note: aiNote })) {
      if (analysisSettings.hasKey) {
        await analyzeNow();
        return;
      }
      const go = await dialog.confirm({
        title: "AI chưa có gì để đọc",
        message: "AI chưa nghe hay xem video này và bạn chưa mô tả nội dung, nên AI không thể viết hook và caption thật. Gắn key AI (Claude hoặc OpenAI) để AI xem hình, key nhận dạng giọng nói để AI nghe lời thoại, hoặc nhập mô tả nội dung ở ô bên dưới.",
        confirmText: "Mở Cài đặt AI",
      });
      if (go) onGoTab("ai");
      return;
    }
    setBusy("ai");
    try {
      const r = await api.caption({ videoId: video.id, platforms: live.length ? live : plats, note: aiNote, tone, lang, connections: Object.fromEntries((live.length ? live : plats).flatMap((p) => (drafts[p].connectionId ? [[p, drafts[p].connectionId]] : []))) });
      setDrafts((d) => mergeCaptions(d, r.captions, (p) => !locked(p), false));
      if (r.captions.hooks?.length) setHooks(r.captions.hooks);
      setMsg({ text: "AI đã viết caption. Hãy đọc lại và sửa trước khi đăng.", tone: "ok" });
    } catch (e) {
      if (e instanceof ApiError && e.body.needKey) {
        const go = await dialog.confirm({ title: "Chưa có API key AI", message: e.message, confirmText: "Mở Cài đặt AI" });
        if (go) onGoTab("ai");
      } else if (e instanceof ApiError && e.body.needInfo) setMsg({ text: e.message, tone: "warn" });
      else setMsg({ text: e instanceof ApiError ? e.message : "AI không viết được caption.", tone: "err" });
    } finally {
      setBusy(null);
    }
  }

  /** Chèn mục lục (chapters) vào mô tả YouTube; đã có mục lục thì thay bằng bản mới. */
  async function addChapters() {
    setMsg(null);
    setBusy("chapters");
    try {
      const { chapters, heardTo } = await api.chapters(video.id);
      const next = withChapters(drafts.youtube.caption, chapters);
      if (next.length > LIMITS.youtubeDescription) return setMsg({ text: "Mô tả quá dài nên không thêm được mục lục. Hãy rút gọn mô tả rồi thử lại.", tone: "warn" });
      upd("youtube", { caption: next });
      setMsg(heardTo < (video.durationSec ?? 0) - 60 && heardTo <= MAX_AUDIO_SECONDS + 1
        ? { text: `Đã thêm ${chapters.length} mục vào mô tả. AI mới nghe 10 phút đầu nên mục lục chỉ tới đó.`, tone: "warn" }
        : { text: `Đã thêm ${chapters.length} mục vào mô tả. Hãy xem lại tên từng mục trước khi đăng.`, tone: "ok" });
    } catch (e) {
      if (e instanceof ApiError && e.body.needKey) {
        if (await dialog.confirm({ title: "Chưa có API key AI", message: e.message, confirmText: "Mở Cài đặt AI" })) onGoTab("ai");
      } else setMsg({ text: e instanceof ApiError ? e.message : "AI chưa chia được mục lục cho video này.", tone: e instanceof ApiError && e.body.needInfo ? "warn" : "err" });
    } finally {
      setBusy(null);
    }
  }

  /** Đọc lời thoại của video đã lưu rồi soạn sẵn caption (khi video chưa được phân tích lúc tải lên). */
  async function analyzeNow() {
    setMsg(null);
    setBusy("analyze");
    try {
      if (isImage) await analyzeImage(video.id, analysisSettings.language);
      else await analyzeVideo(video.id, () => fetchSavedVideo(video.id), analysisSettings.language);
      const r = await api.videoUrl(video.id);
      if (r.analysis) {
        prefilledRef.current = false;
        setPrefilled(false);
        setAnalysis(r.analysis);
        setMsg(r.analysis.status === "no_speech" ? { text: r.analysis.error ?? "AI chưa nghe được lời thoại hay xem được hình của video này.", tone: "warn" } : r.analysis.draft ? { text: "AI đã xem và nghe video rồi soạn sẵn caption. Hãy đọc lại và sửa trước khi đăng.", tone: "ok" } : { text: r.analysis.error ?? "AI đã xem và nghe video.", tone: "warn" });
      }
    } catch (e) {
      if (e instanceof ApiError && e.body.needKey) {
        const go = await dialog.confirm({ title: "Chưa có key AI cho bước này", message: e.message, confirmText: "Mở Cài đặt AI" });
        if (go) onGoTab("ai");
      } else setMsg({ text: e instanceof ApiError ? e.message : "AI chưa đọc được video.", tone: "err" });
    } finally {
      setBusy(null);
    }
  }

  /** Dùng một hook: tiêu đề YouTube, hoặc dòng đầu của caption (thay hook đã chọn trước đó nếu có). */
  function pickHook(h: string) {
    if (active === "youtube") {
      upd("youtube", { title: h.slice(0, LIMITS.youtubeTitle) });
      return;
    }
    const lines = drafts[active].caption.split("\n");
    const rest = hooks.includes((lines[0] ?? "").trim()) ? lines.slice(1) : lines;
    upd(active, { caption: [h, ...rest].join("\n").trim() });
  }

  function copyCaption() {
    const src = drafts[active];
    setDrafts((d) => {
      const n = { ...d };
      for (const p of plats) if (p !== active && !locked(p)) n[p] = { ...n[p], caption: src.caption, hashtags: src.hashtags };
      return n;
    });
    setMsg({ text: "Đã chép caption và hashtag sang các tab khác.", tone: "ok" });
  }

  const d = drafts[active];
  const accs = accounts.filter((a) => a.platform === active);
  const post = postOf(active);
  const tagCount = parseTags(d.hashtags).length;
  const issues = contentIssues(build(active, null), kind);
  const captionMax =
    active === "youtube"
      ? LIMITS.youtubeDescription
      : active === "tiktok"
        ? isImage
          ? LIMITS.tiktokPhotoDescription
          : LIMITS.tiktokCaption
        : active === "linkedin"
          ? LIMITS.linkedinCaption
          : active === "instagram"
            ? LIMITS.instagramCaption
            : LIMITS.facebookCaption;

  return (
    <div className={s.overlay} role="dialog" aria-modal="true" aria-label="Soạn bài" onClick={(e) => e.target === e.currentTarget && !busy && onClose()}>
      <div className={s.modal}>
        <div className={s.modalHead}>
          <strong data-i18n-skip>{video.title || "(chưa đặt tên)"}</strong>
          <span className={s.spacer} />
          <button className={s.closeBtn} onClick={onClose} disabled={!!busy} aria-label="Đóng">
            <svg width="14" height="14" viewBox="0 0 14 14" fill="none" aria-hidden>
              <path d="M3 3l8 8M11 3l-8 8" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
            </svg>
          </button>
        </div>
        <div className={s.modalBody}>
          <div className={s.form}>
            {isImage ? (
              url ? <img className={s.preview} src={url} alt="" style={{ ...frame, objectFit: "contain", background: "var(--k-b-238-240-246-1000, #eef0f6)" }} onLoad={(e) => fitRatio(e.currentTarget.naturalWidth, e.currentTarget.naturalHeight)} /> : <div className={`${s.preview} ${s.thumbEmpty}`} style={frame}>🖼</div>
            ) : url ? (
              <video className={s.preview} style={frame} src={`${url}#t=${previewAt}`} poster={poster} controls playsInline preload="metadata" onLoadedMetadata={(e) => fitRatio(e.currentTarget.videoWidth, e.currentTarget.videoHeight)} />
            ) : <div className={`${s.preview} ${s.thumbEmpty}`} style={frame}>▶</div>}
            {!isImage && cover !== undefined && (
              <CoverPicker videoId={video.id} videoUrl={url} durationSec={video.durationSec} ratio={ratio} value={cover} onChange={setCover} disabled={!!busy || live.length === 0} />
            )}
            <div className={s.aiBox}>
              <button type="button" className={s.aiToggle} aria-expanded={aiOpen} onClick={() => setAiOpen((o) => !o)}>
                <span>✨ Nhờ AI viết caption</span>
                <span aria-hidden>{aiOpen ? "▴" : "▾"}</span>
              </button>
              {aiOpen && (
                <div className={s.form} style={{ marginTop: 10 }}>
                  <div className={s.aiHint}>
                    <strong>Cách dùng</strong>
                    <ol>
                      <li>{isImage ? "Bấm \"AI xem ảnh\" để AI hiểu nội dung ảnh, hoặc tự gõ vài dòng mô tả (sản phẩm, ưu đãi, lời kêu gọi)." : "Bấm \"AI xem và nghe video\" để AI hiểu nội dung video, hoặc tự gõ vài dòng mô tả (sản phẩm, ưu đãi, lời kêu gọi)."}</li>
                      <li>Chọn giọng văn nếu muốn (để trống thì AI tự chọn).</li>
                      <li>Bấm "AI viết caption": AI viết hook và caption cho các nền tảng đang bật, bạn đọc lại và sửa trước khi đăng.</li>
                    </ol>
                  </div>
                  <div className={s.field}>
                    <label className={s.label} htmlFor="ai-note">{isImage ? "Mô tả cho AI (nội dung ảnh, sản phẩm, lời kêu gọi)" : "Mô tả cho AI (nội dung video, sản phẩm, lời kêu gọi)"}</label>
                    <textarea id="ai-note" className={s.textarea} value={aiNote} maxLength={2000} onChange={(e) => setAiNote(e.target.value)} placeholder="Ví dụ: hướng dẫn phối đồ áo thun trắng, giảm 20% tới chủ nhật" />
                  </div>
                  <div className={s.field}>
                    <label className={s.label} htmlFor="ai-tone">Giọng văn</label>
                    <input id="ai-tone" className={s.input} value={tone} maxLength={100} onChange={(e) => setTone(e.target.value)} placeholder="thân thiện, hài hước, chuyên gia…" />
                  </div>
                  <button className={s.btn} onClick={ai} disabled={!!busy}>{busy === "ai" ? <><Spinner size={12} inline />Đang viết…</> : "✨ AI viết caption"}</button>
                  {!hasTranscript && (
                    <>
                      <button className={s.btn} onClick={analyzeNow} disabled={!!busy}>{busy === "analyze" ? <><Spinner size={12} inline />{isImage ? "Đang xem ảnh…" : "Đang xem và nghe video…"}</> : isImage ? "👁 AI xem ảnh" : "🎧 AI xem và nghe video"}</button>
                      {!hasEnoughInfo({ note: aiNote }) && (
                        <span className={`${s.small} ${s.muted}`}>
                          {isImage
                            ? "AI viết hook và caption dựa trên nội dung ảnh (sau khi bấm nút trên) hoặc mô tả bạn nhập. Chưa có gì trong số đó thì AI chưa viết được."
                            : "AI viết hook và caption dựa trên lời thoại và hình ảnh của video (sau khi bấm nút trên) hoặc mô tả bạn nhập. Chưa có gì trong số đó thì AI chưa viết được."}
                        </span>
                      )}
                    </>
                  )}
                  {hasTranscript && <span className={`${s.small} ${s.muted}`}>{isImage ? "AI đã xem ảnh này và dùng nó khi viết caption." : "AI đã xem và nghe video này và dùng nó khi viết caption."}</span>}
                </div>
              )}
            </div>
          </div>
          <div className={s.mid}>
            <span className={s.label}>Nền tảng</span>
            {plats.map((p) => (
              <div key={p} className={s.plat} data-on={active === p} data-off={!drafts[p].enabled || locked(p)}>
                <button type="button" className={s.platPick} onClick={() => setActive(p)}>
                  <PlatformIcon platform={p} size={22} className={s.picon} />
                  <span>{label(p)}</span>
                </button>
                <label className={s.switch} title={BETA_LOCKED.includes(p) ? BETA_LOCK_NOTE : locked(p) ? "Bài đã đăng hoặc đang đăng" : undefined}>
                  <input type="checkbox" checked={drafts[p].enabled && !locked(p)} disabled={locked(p)} onChange={(e) => { upd(p, { enabled: e.target.checked }); setActive(p); }} aria-label={`Đăng lên ${label(p)}`} />
                  <span className={s.track} aria-hidden />
                </label>
              </div>
            ))}
            <span className={s.label} style={{ marginTop: 14 }}>Ngày đăng</span>
            <ScheduleCalendar
              value={sameTime ? time : d.time || time}
              onChange={(v) => (sameTime ? setTime(v) : upd(active, { time: v }))}
              kind={timeKind(kind, video)}
              marked={new Set((posts ?? []).filter((x) => x.scheduledAt && x.status !== "canceled").map((x) => vnDay(x.scheduledAt!)))}
            />
          </div>
          <div>
            <div className={s.ptabs} role="tablist">
              {plats.map((p) => (
                <button key={p} role="tab" className={s.ptab} data-p={p} aria-selected={active === p} data-off={!drafts[p].enabled || locked(p)} onClick={() => setActive(p)}>
                  <PlatformIcon platform={p} size={16} className={s.picon} />
                  {label(p)}
                  {postOf(p) && postOf(p)!.status !== "canceled" && <span className={s.dot} data-s={postOf(p)!.status}>{postStatusLabel(postOf(p)!)}</span>}
                </button>
              ))}
            </div>
            {prefilled && <div className={`${s.notice} ${s.info}`} style={{ marginBottom: 12 }}>{isImage ? "AI đã soạn sẵn nội dung từ ảnh. Hãy đọc lại và sửa trước khi đăng." : "AI đã soạn sẵn nội dung từ lời thoại của video. Hãy đọc lại và sửa trước khi đăng."}</div>}
            {BETA_LOCKED.includes(active) ? (
              <div className={s.form}><div className={`${s.notice} ${s.info}`}>🔒 {BETA_LOCK_NOTE}</div></div>
            ) : locked(active) && post ? (
              <div className={s.form}>
                <div className={`${s.notice} ${post.status === "published" ? s.ok : s.warn}`}>
                  {postStatusLabel(post)}
                  {post.remoteUrl && (
                    <>
                      {" · "}
                      <a href={post.remoteUrl} target="_blank" rel="noreferrer">Mở bài đăng</a>
                    </>
                  )}
                </div>
                {post.notice && <div className={`${s.notice} ${s.info}`}>{post.notice}</div>}
                <p className={s.muted}>Bài đã đăng hoặc đang đăng nên không sửa được ở đây.</p>
              </div>
            ) : (
              <div className={s.form}>
                {!d.enabled && <p className={s.muted}>Nền tảng này đang tắt. Bật công tắc ở danh sách Nền tảng để đăng.</p>}
                {post?.status === "failed" && post.lastError && <div className={`${s.notice} ${s.err}`} data-i18n-skip>{post.lastError}</div>}
                {d.enabled && (
                  <>
                    <div className={s.field}>
                      <label className={s.label} htmlFor="acc">{active === "facebook" ? "Fanpage" : active === "youtube" ? "Kênh YouTube" : active === "linkedin" ? "Tài khoản LinkedIn" : active === "instagram" ? "Tài khoản Instagram" : "Tài khoản TikTok"}</label>
                      {accs.length === 0 ? (
                        <div className={`${s.notice} ${s.warn}`}>
                          Chưa kết nối tài khoản {PLATFORM_LABEL[active]}. <button className={s.link} onClick={() => onGoTab("accounts")}>Kết nối</button>
                        </div>
                      ) : (
                        <select id="acc" className={s.select} value={d.connectionId ?? ""} onChange={(e) => upd(active, { connectionId: e.target.value || null })}>
                          <option value="">Chọn tài khoản…</option>
                          {accs.map((a) => (
                            <option key={a.id} value={a.id} disabled={a.status !== "active"} data-i18n-skip>
                              {a.channelName ? `${a.channelName} · ` : ""}{a.accountName ?? a.accountId}
                              {a.status !== "active" ? " (cần kết nối lại)" : ""}
                            </option>
                          ))}
                        </select>
                      )}
                    </div>
                    {active === "tiktok" && <TiktokCreator creator={creator} />}
                    {!isImage && <FormatNote platform={active} video={video} />}
                    {active === "linkedin" && liExpiring && (
                      <div className={`${s.notice} ${s.warn}`}>Quyền LinkedIn của tài khoản này hết hạn trước giờ đăng. Hãy kết nối lại LinkedIn ở tab Tài khoản, không thì bài sẽ không đăng được.</div>
                    )}
                    {active === "tiktok" && isImage && (
                      <div className={s.field}>
                        <label className={s.label} htmlFor="tt-title">Tiêu đề trên TikTok (không bắt buộc)</label>
                        <input id="tt-title" className={s.input} value={d.title} maxLength={LIMITS.tiktokPhotoTitle} onChange={(e) => upd("tiktok", { title: e.target.value })} placeholder="Bỏ trống thì lấy dòng đầu của caption" />
                        <span className={s.count}>{d.title.length}/{LIMITS.tiktokPhotoTitle}</span>
                      </div>
                    )}
                    {active === "youtube" && (
                      <div className={s.field}>
                        <label className={s.label} htmlFor="yt-title">Tiêu đề</label>
                        <input id="yt-title" className={s.input} value={d.title} maxLength={LIMITS.youtubeTitle} onChange={(e) => upd("youtube", { title: e.target.value })} />
                        <span className={s.count}>{d.title.length}/{LIMITS.youtubeTitle}</span>
                      </div>
                    )}
                    {hooks.length > 0 && (
                      <div className={s.field}>
                        <span className={s.label}>{active === "youtube" ? "Gợi ý tiêu đề có hook" : "Gợi ý câu mở đầu có hook"}</span>
                        <div className={s.chips}>
                          {hooks.map((h) => (
                            <button key={h} type="button" className={s.chip} onClick={() => pickHook(h)} title="Bấm để dùng" data-i18n-skip>{h}</button>
                          ))}
                        </div>
                      </div>
                    )}
                    <div className={s.field}>
                      <label className={s.label} htmlFor="caption">{active === "youtube" ? "Mô tả" : "Caption"}</label>
                      {active === "youtube" && !isImage && postFormat("youtube", video) === "long" && (video.durationSec ?? 0) >= MIN_CHAPTER_VIDEO_SEC && (
                        <div className={s.row}><button type="button" className={s.link} onClick={() => void addChapters()} disabled={busy !== null || locked("youtube")}>{busy === "chapters" ? "AI đang chia mục lục…" : "AI chia mục lục video"}</button></div>
                      )}
                      <CaptionEditor id="caption" value={d.caption} maxLength={captionMax} used={composeCaption(d.caption, parseTags(d.hashtags)).length} placeholder={active === "youtube" ? "Viết mô tả video. Xuống dòng và cách dòng sẽ được giữ nguyên khi đăng." : "Viết caption. Xuống dòng và cách dòng sẽ được giữ nguyên khi đăng."} onChange={(v) => upd(active, { caption: v })} />
                    </div>
                    <div className={s.field}>
                      <label className={s.label} htmlFor="tags">Hashtag</label>
                      <input id="tags" className={s.input} value={d.hashtags} onChange={(e) => upd(active, { hashtags: e.target.value })} placeholder="#review #thoitrang" />
                      <span className={s.count} data-over={tagCount > hashtagLimit(active) ? "1" : "0"} style={tagCount > hashtagLimit(active) ? { color: "#d92d20", fontWeight: 600 } : undefined}>{tagCount}/{hashtagLimit(active)} hashtag</span>
                    </div>
                    {issues.length > 0 && (
                      <div className={`${s.notice} ${s.err}`} role="alert">
                        {issues.map((m) => <div key={m}>{m}</div>)}
                      </div>
                    )}
                    {!isImage && hasSubtitled && (
                      <label className={s.check}>
                        <input type="checkbox" checked={d.options.useSubtitled === true} onChange={(e) => opt(active, { useSubtitled: e.target.checked })} />
                        Dùng bản có phụ đề (đã in vào video)
                      </label>
                    )}
                    <div className={s.row}>
                      <button className={s.link} onClick={copyCaption}>Sao chép caption sang tab khác</button>
                    </div>
                    {active !== "youtube" && <CarouselStory platform={active} kind={kind} video={video} options={d.options} onChange={(o) => opt(active, o)} />}
                    {active === "youtube" && <YoutubeOptionsForm options={d.options} hashtags={parseTags(d.hashtags)} connectionId={d.connectionId} onChange={(o) => opt("youtube", o)} onGoTab={onGoTab} />}
                    {active === "youtube" && !isImage && <YoutubeFunnel key={video.id} video={video} options={d.options} onChange={(o) => opt("youtube", o)} />}
                    {active === "linkedin" && (
                      <div className={s.field}>
                        <label className={s.label} htmlFor="li-vis">Ai được xem bài này</label>
                        <select id="li-vis" className={s.select} value={String(d.options.visibility ?? "PUBLIC")} onChange={(e) => opt("linkedin", { visibility: e.target.value })}>
                          {LINKEDIN_VISIBILITY.map((v) => (
                            <option key={v} value={v}>{v === "PUBLIC" ? "Mọi người" : "Chỉ người kết nối"}</option>
                          ))}
                        </select>
                      </div>
                    )}
                    {active === "tiktok" && <TiktokOptionsForm image={isImage} options={d.options} creator={creator} consent={d.consent} onConsent={(c) => upd("tiktok", { consent: c })} onChange={(o) => opt("tiktok", o)} />}
                    {!sameTime && (
                      <div className={s.field}>
                        <label className={s.label} htmlFor="ptime">Giờ đăng trên {label(active)} (giờ Việt Nam)</label>
                        <input id="ptime" type="datetime-local" className={s.input} value={d.time || time} onChange={(e) => upd(active, { time: e.target.value })} />
                      </div>
                    )}
                  </>
                )}
              </div>
            )}
          </div>
        </div>
        <div className={s.footWrap}>
        {msg && <div className={`${s.notice} ${msg.tone === "ok" ? s.ok : msg.tone === "warn" ? s.warn : s.err}`} style={{ margin: "8px 16px" }} role="status">{msg.text}</div>}
        <ReviewBar review={review} creating={busy === "review"} busy={!!busy} blocked={live.length === 0 || commercialMissing} onShare={() => void save("review")} onRevoked={() => void loadReview()} />
        <div className={s.modalFoot}>
          <label className={s.switch}>
            <input type="checkbox" checked={sameTime} onChange={(e) => setSameTime(e.target.checked)} />
            <span className={s.track} aria-hidden />
            <span>Cùng một giờ cho mọi nền tảng</span>
          </label>
          {sameTime && <input type="datetime-local" className={s.input} value={time} onChange={(e) => setTime(e.target.value)} aria-label="Giờ đăng (giờ Việt Nam)" />}
          <span className={`${s.small} ${s.muted}`}>Giờ Việt Nam</span>
          <span className={s.spacer} />
          <button className={s.btn} onClick={() => save("draft")} disabled={!!busy}>{busy === "draft" ? <><Spinner size={12} inline />Đang lưu…</> : "Lưu nháp"}</button>
          <button className={s.btn} onClick={() => save("schedule")} title={commercialMissing ? TT_COMMERCIAL_HINT : undefined} disabled={!!busy || live.length === 0 || commercialMissing}>{busy === "schedule" ? <><Spinner size={12} inline />Đang lưu…</> : "Lên lịch"}</button>
          <button className={`${s.btn} ${s.primary}`} onClick={() => save("now")} title={commercialMissing ? TT_COMMERCIAL_HINT : undefined} disabled={!!busy || live.length === 0 || commercialMissing}>
            {busy === "now" ? <><Spinner size={12} inline />Đang đăng…</> : live.length === plats.length && plats.length > 1 ? "Đăng lên tất cả ngay" : `Đăng ngay (${live.length})`}
          </button>
        </div>
        </div>
      </div>
      {(busy === "draft" || busy === "schedule" || busy === "now") && (
        <div className={s.waitLayer} role="status" aria-live="polite">
          <div className={s.waitCard}>
            <Spinner size={28} />
            <strong>Vui lòng đợi…</strong>
            <span className={`${s.small} ${s.muted}`}>{busy === "now" ? "Đang đăng bài lên các nền tảng. Đừng đóng cửa sổ này." : busy === "schedule" ? "Đang lưu lịch đăng. Đừng đóng cửa sổ này." : "Đang lưu bản nháp. Đừng đóng cửa sổ này."}</span>
          </div>
        </div>
      )}
    </div>
  );
}

/** Một dòng trong hộp kết quả đăng bài; lỗi gốc của nền tảng để riêng (chữ chọn được) cho dễ tra cứu. */
function ResultLine({ name, text, note }: { name?: string; text: string; note?: string | null }) {
  const e = splitPostError(text);
  return (
    <div className={s.resultLine}>
      {name && <strong>{name}</strong>}
      <span>{e.text}</span>
      {e.cause && <span>{e.cause}</span>}
      {note && <span>{note}</span>}
      {e.raw && <code data-i18n-skip>{e.raw}</code>}
    </div>
  );
}

function TiktokCreator({ creator }: { creator: CreatorInfo | { error: string } | null }) {
  if (!creator) return null;
  if ("error" in creator) return <div className={`${s.notice} ${s.err}`}>{creator.error}</div>;
  return (
    <div className={s.creator}>
      {creator.avatarUrl && <img className={s.avatar} src={creator.avatarUrl} alt="" referrerPolicy="no-referrer" />}
      <div>
        <div><strong data-i18n-skip>{creator.nickname ?? creator.username}</strong></div>
        {creator.username && <div className={`${s.small} ${s.muted}`} data-i18n-skip>@{creator.username}</div>}
      </div>
    </div>
  );
}

function YoutubeOptionsForm({ options, hashtags, connectionId, onChange, onGoTab }: { options: Record<string, unknown>; hashtags: string[]; connectionId: string | null; onChange: (o: Record<string, unknown>) => void; onGoTab: (t: "accounts" | "ai") => void }) {
  // Playlist + danh mục lấy từ chính kênh đã chọn (đổi kênh thì tải lại).
  const [info, setInfo] = useState<YoutubeInfo | null>(null);
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    setInfo(null);
    setErr(null);
    if (!connectionId) return;
    let off = false;
    setLoading(true);
    api
      .youtubeInfo(connectionId)
      .then((r) => !off && setInfo(r))
      .catch((e) => !off && setErr(e instanceof ApiError ? e.message : "Không lấy được playlist và danh mục từ YouTube."))
      .finally(() => !off && setLoading(false));
    return () => {
      off = true;
    };
  }, [connectionId]);

  const ytUsed = ytTagsUsed([...(Array.isArray(options.tags) ? (options.tags as string[]) : []), ...hashtags]);
  const categories = info?.categories ?? YT_CATEGORIES.map(([id, title]) => ({ id, title }));
  const catId = String(options.categoryId ?? "22");
  const hasCat = categories.some((c) => c.id === catId);
  const playlistId = typeof options.playlistId === "string" ? options.playlistId : "";
  const playlists = info?.playlists ?? [];
  const known = !playlistId || playlists.some((p) => p.id === playlistId);

  return (
    <div className={s.two}>
      <div className={s.field}>
        <label className={s.label} htmlFor="yt-privacy">Quyền xem</label>
        <select id="yt-privacy" className={s.select} value={String(options.privacy ?? "public")} onChange={(e) => onChange({ privacy: e.target.value })}>
          <option value="public">Công khai</option>
          <option value="unlisted">Không công khai (ai có link xem được)</option>
          <option value="private">Riêng tư</option>
        </select>
      </div>
      <div className={s.field}>
        <label className={s.label} htmlFor="yt-cat">Danh mục</label>
        <select id="yt-cat" className={s.select} value={catId} onChange={(e) => onChange({ categoryId: e.target.value })}>
          {!hasCat && <option value={catId}>Danh mục {catId}</option>}
          {categories.map((c) => (
            <option key={c.id} value={c.id} data-i18n-skip={info?.categories ? "" : undefined}>{c.title}</option>
          ))}
        </select>
      </div>
      <div className={s.field} style={{ gridColumn: "1 / -1" }}>
        <label className={s.label} htmlFor="yt-playlist">Playlist</label>
        {!connectionId ? (
          <select id="yt-playlist" className={s.select} disabled>
            <option>Chọn kênh YouTube trước</option>
          </select>
        ) : (
          <select id="yt-playlist" className={s.select} value={playlistId} disabled={loading || !!err} onChange={(e) => onChange({ playlistId: e.target.value || undefined })}>
            <option value="">{loading ? "Đang tải playlist…" : "Không thêm vào playlist"}</option>
            {!known && <option value={playlistId}>Playlist đã chọn trước đó</option>}
            {playlists.map((p) => (
              <option key={p.id} value={p.id} data-i18n-skip>{p.title}</option>
            ))}
          </select>
        )}
        {err && <span className={`${s.small} ${s.muted}`} data-i18n-skip>{err}</span>}
        {info?.playlistError && !info.needsReconnect && <span className={`${s.small} ${s.muted}`} data-i18n-skip>{info.playlistError}</span>}
        {info && !err && info.needsReconnect && (
          <span className={`${s.small} ${s.muted}`}>
            Cần cấp thêm quyền quản lý playlist cho YouTube. <button type="button" className={s.link} onClick={() => onGoTab("accounts")}>Kết nối lại kênh</button> rồi tích đủ các quyền.
          </span>
        )}
        {info && !err && !info.needsReconnect && playlists.length === 0 && <span className={`${s.small} ${s.muted}`}>Kênh này chưa có playlist nào. Tạo playlist trong YouTube Studio rồi quay lại.</span>}
      </div>
      <div className={s.field}>
        <label className={s.label} htmlFor="yt-tags">Thẻ YouTube</label>
        <input
          id="yt-tags"
          className={s.input}
          value={Array.isArray(options.tags) ? (options.tags as string[]).join(", ") : ""}
          onChange={(e) => onChange({ tags: e.target.value.split(",").map((t) => t.trim()).filter(Boolean).slice(0, 30) })}
          placeholder="thời trang, review"
        />
        <span className={s.count} style={ytUsed > YT_TAGS_MAX ? { color: "#d92d20", fontWeight: 600 } : undefined} >{`${ytUsed}/${YT_TAGS_MAX} ký tự (gồm cả hashtag)`}</span>
      </div>
      <label className={s.check} style={{ alignSelf: "end" }}>
        <input type="checkbox" checked={options.madeForKids === true} onChange={(e) => onChange({ madeForKids: e.target.checked })} />
        <span>Video dành cho trẻ em</span>
      </label>
    </div>
  );
}

function TiktokOptionsForm({
  image,
  options,
  creator,
  consent,
  onConsent,
  onChange,
}: {
  image: boolean;
  options: Record<string, unknown>;
  creator: CreatorInfo | { error: string } | null;
  consent: boolean;
  onConsent: (v: boolean) => void;
  onChange: (o: Record<string, unknown>) => void;
}) {
  const info = creator && "privacyOptions" in creator ? creator : null;
  const commercial = options.__commercial === true;
  const branded = options.brand_content_toggle === true;
  const privacy = options.privacy_level as TiktokPrivacy | undefined;
  return (
    <div className={s.form}>
      <div className={s.field}>
        <span className={s.label}>{image ? "Ai được xem bài này" : "Ai được xem video này"}</span>
        {info ? (
          <select className={s.select} aria-label="Ai được xem" value={privacy ?? ""} onChange={(e) => onChange({ privacy_level: e.target.value || undefined })}>
            <option value="">Chọn ai được xem…</option>
            {info.privacyOptions.map((p) => (
              <option key={p} value={p} disabled={p === "SELF_ONLY" && branded} title={p === "SELF_ONLY" && branded ? "Nội dung có thương hiệu không thể để riêng tư" : undefined}>
                {TIKTOK_PRIVACY_LABEL[p]}
              </option>
            ))}
          </select>
        ) : (
          <span className={s.muted}>Chọn tài khoản TikTok để xem các lựa chọn.</span>
        )}
        {branded && <span className={`${s.small} ${s.muted}`}>Nội dung có thương hiệu không thể để riêng tư</span>}
        {info && info.privacyOptions.length === 1 && info.privacyOptions[0] === "SELF_ONLY" && (
          <span className={`${s.small} ${s.muted}`}>App Cerno chưa được TikTok duyệt nên hiện chỉ đăng được ở chế độ Chỉ mình tôi. Sau khi đăng, bạn có thể đổi quyền xem trong app TikTok.</span>
        )}
      </div>
      <div className={s.field}>
        <span className={s.label}>Cho phép người xem</span>
        <div className={s.row}>
          {(
            [
              ["disable_comment", "Bình luận", info?.commentDisabled],
              ["disable_duet", "Duet", info?.duetDisabled],
              ["disable_stitch", "Stitch", info?.stitchDisabled],
            ] as [string, string, boolean | undefined][]
          )
            .filter(([k]) => !image || k === "disable_comment").map(([k, label, off]) => (
            <label key={k} className={s.check} title={off ? "Tài khoản TikTok đã tắt tính năng này" : undefined}>
              <input type="checkbox" disabled={!!off} checked={!off && options[k] === false} onChange={(e) => onChange({ [k]: !e.target.checked })} />
              <span>{label}</span>
            </label>
          ))}
        </div>
      </div>
      <div className={s.field}>
        <label className={s.check}>
          <input
            type="checkbox"
            checked={commercial}
            onChange={(e) => onChange(e.target.checked ? { __commercial: true } : { __commercial: false, brand_content_toggle: false, brand_organic_toggle: false })}
          />
          <span>
            <strong>Khai báo nội dung thương mại</strong>
            <br />
            <span className={`${s.small} ${s.muted}`}>{image ? "Bật nếu bài quảng bá bản thân, sản phẩm của bạn, hoặc của bên thứ ba." : "Bật nếu video quảng bá bản thân, sản phẩm của bạn, hoặc của bên thứ ba."}</span>
          </span>
        </label>
        {commercial && (
          <div className={s.form} style={{ paddingLeft: 24 }}>
            <label className={s.check}>
              <input type="checkbox" checked={options.brand_organic_toggle === true} onChange={(e) => onChange({ brand_organic_toggle: e.target.checked })} />
              <span>Thương hiệu của bạn</span>
            </label>
            <label className={s.check}>
              <input
                type="checkbox"
                checked={branded}
                onChange={(e) => onChange(e.target.checked && privacy === "SELF_ONLY" ? { brand_content_toggle: true, privacy_level: undefined } : { brand_content_toggle: e.target.checked })}
              />
              <span>Nội dung có thương hiệu (hợp tác với đối tác)</span>
            </label>
            {branded ? (
              <span className={`${s.small} ${s.muted}`}>{image ? "Ảnh của bạn sẽ có nhãn \"Hợp tác trả phí\"." : "Video của bạn sẽ có nhãn \"Hợp tác trả phí\"."}</span>
            ) : options.brand_organic_toggle === true ? (
              <span className={`${s.small} ${s.muted}`}>{image ? "Ảnh của bạn sẽ có nhãn \"Nội dung quảng cáo\"." : "Video của bạn sẽ có nhãn \"Nội dung quảng cáo\"."}</span>
            ) : (
              <span className={`${s.small} ${s.muted}`}>{TT_COMMERCIAL_HINT}</span>
            )}
          </div>
        )}
      </div>
      <label className={s.check}>
        <input type="checkbox" checked={consent} onChange={(e) => onConsent(e.target.checked)} />
        <span>
          {image ? "Tôi đồng ý cho Cerno gửi ảnh và caption này lên TikTok. Bằng việc đăng, tôi đồng ý với" : "Tôi đồng ý cho Cerno gửi video và caption này lên TikTok. Bằng việc đăng, tôi đồng ý với"}{" "}
          {branded && (
            <>
              <a href="https://www.tiktok.com/legal/page/global/bc-policy/en" target="_blank" rel="noreferrer">Chính sách nội dung có thương hiệu</a> và{" "}
            </>
          )}
          <a href="https://www.tiktok.com/legal/page/global/music-usage-confirmation/en" target="_blank" rel="noreferrer">Xác nhận sử dụng âm nhạc</a> của TikTok.
        </span>
      </label>
      <span className={`${s.small} ${s.muted}`}>{image ? "Sau khi gửi, TikTok cần vài phút để xử lý trước khi bài xuất hiện trên hồ sơ." : "Sau khi gửi, TikTok cần vài phút để xử lý trước khi video xuất hiện trên hồ sơ."}</span>
    </div>
  );
}

/** Ghi chú video ngắn/dài cho nền tảng đang soạn: Cerno tự chọn Reels/Shorts hay video thường theo thời lượng + khung hình. */
function FormatNote({ platform, video }: { platform: Platform; video: VideoItem }) {
  const fmt = postFormat(platform, video);
  const min = video.durationSec !== null ? Math.round(video.durationSec / 60) : null;
  if (platform === "instagram") {
    if (video.durationSec !== null && (video.durationSec < IG_VIDEO_MIN_SEC || video.durationSec > IG_VIDEO_MAX_SEC + 0.5))
      return <div className={`${s.notice} ${s.warn}`}>Instagram chỉ nhận video từ 3 giây tới 15 phút. Video này sẽ không đăng được lên Instagram.</div>;
    return <div className={`${s.small} ${s.muted}`}>Mọi video lên Instagram đều được đăng thành Reels (tối đa 15 phút).</div>;
  }
  if (platform === "facebook")
    return fmt === "long" ? (
      <div className={`${s.small} ${s.muted}`}>Video dài{min ? ` (~${min} phút)` : ""} hoặc khung ngang: Cerno đăng thành video thường của Page (Reels chỉ nhận video dọc tối đa 90 giây).</div>
    ) : (
      <div className={`${s.small} ${s.muted}`}>Video dọc ngắn: Cerno đăng thành Reels.</div>
    );
  if (platform === "youtube")
    return fmt === "long" ? (
      <div className={`${s.small} ${s.muted}`}>Video dài{min ? ` (~${min} phút)` : ""} hoặc khung ngang: đăng thành video thường trên kênh.</div>
    ) : (
      <div className={`${s.small} ${s.muted}`}>Video dọc tối đa 3 phút: YouTube tự xếp vào Shorts.</div>
    );
  return null;
}
