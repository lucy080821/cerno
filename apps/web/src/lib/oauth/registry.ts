import { facebookPages } from "./facebook";
import { googleYoutube } from "./google";
import { googleYoutubePublish } from "./google-publish";
import { instagram } from "./instagram";
import { linkedin } from "./linkedin";
import { tiktok } from "./tiktok";
import { tiktokShop } from "./tiktok-shop";
import type { OAuthProvider } from "./types";

/** Thêm nhà cung cấp mới (TikTok, Meta...) = viết một file `OAuthProvider` và thêm vào đây. */
const PROVIDERS: Record<string, OAuthProvider> = {
  [googleYoutube.id]: googleYoutube,
  [tiktokShop.id]: tiktokShop,
  [googleYoutubePublish.id]: googleYoutubePublish,
  [facebookPages.id]: facebookPages,
  [tiktok.id]: tiktok,
  [instagram.id]: instagram,
  [linkedin.id]: linkedin,
};

export function getProvider(id: string): OAuthProvider | null {
  return Object.prototype.hasOwnProperty.call(PROVIDERS, id) ? PROVIDERS[id]! : null;
}
export const providerIds = (): string[] => Object.keys(PROVIDERS);
