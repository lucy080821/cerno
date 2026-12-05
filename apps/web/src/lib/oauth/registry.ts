import { googleYoutube } from "./google";
import { tiktokShop } from "./tiktok-shop";
import type { OAuthProvider } from "./types";

/** Thêm nhà cung cấp mới (TikTok, Meta...) = viết một file `OAuthProvider` và thêm vào đây. */
const PROVIDERS: Record<string, OAuthProvider> = {
  [googleYoutube.id]: googleYoutube,
  [tiktokShop.id]: tiktokShop,
};

export function getProvider(id: string): OAuthProvider | null {
  return Object.prototype.hasOwnProperty.call(PROVIDERS, id) ? PROVIDERS[id]! : null;
}
export const providerIds = (): string[] => Object.keys(PROVIDERS);
