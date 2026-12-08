import { YT_READONLY, identifyChannel, revokeGoogle, tokenCall } from "./google";
import type { OAuthProvider } from "./types";

/**
 * Google + quyền TẢI VIDEO lên YouTube (đăng Shorts). Tách khỏi `google_youtube` (chỉ đọc Analytics) để người chỉ xem số liệu
 * không bị xin quyền tải lên. `youtube.upload` là quyền NHẠY CẢM: project chưa xác minh thì video tải qua API bị ép riêng tư,
 * và chỉ người trong danh sách Test users đăng nhập được.
 */
export const YT_UPLOAD = "https://www.googleapis.com/auth/youtube.upload";
/** Quyền thêm video vào playlist (`playlistItems.insert`). Không bắt buộc: thiếu thì vẫn đăng được, chỉ không thêm được vào playlist. */
export const YT_MANAGE = "https://www.googleapis.com/auth/youtube.force-ssl";

export const googleYoutubePublish: OAuthProvider = {
  id: "google_youtube_publish",
  label: "YouTube (đăng video)",
  scopes: [YT_UPLOAD, YT_READONLY, YT_MANAGE],
  requiredScopes: [YT_UPLOAD, YT_READONLY],
  configured: (env) => !!env.GOOGLE_CLIENT_ID?.trim() && !!env.GOOGLE_CLIENT_SECRET?.trim(),
  authorizeUrl({ redirectUri, state, env }) {
    const q = new URLSearchParams({
      client_id: env.GOOGLE_CLIENT_ID ?? "",
      redirect_uri: redirectUri,
      response_type: "code",
      scope: [YT_UPLOAD, YT_READONLY, YT_MANAGE].join(" "),
      access_type: "offline",
      prompt: "consent",
      include_granted_scopes: "false",
      state,
    });
    return `https://accounts.google.com/o/oauth2/v2/auth?${q}`;
  },
  exchange: ({ code, redirectUri, env, f = fetch }) => tokenCall({ code, redirect_uri: redirectUri, grant_type: "authorization_code" }, env, f, Date.now()),
  refresh: ({ refreshToken, env, f = fetch }) => tokenCall({ refresh_token: refreshToken, grant_type: "refresh_token" }, env, f, Date.now()),
  identify: ({ accessToken, f = fetch }) => identifyChannel(accessToken, f),
  revoke: ({ token, f = fetch }) => revokeGoogle(token, f),
};
