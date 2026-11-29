import { Template, z } from "@dashboard/schema";
import { BAN_HANG } from "./ban-hang";
import { BAN_HANG_DA_KENH } from "./ban-hang-da-kenh";
import { LAI_TUNG_DON } from "./lai-tung-don";
import { QUANG_CAO_FACEBOOK } from "./quang-cao-facebook";
import { QUANG_CAO_DA_NEN_TANG } from "./quang-cao-da-nen-tang";
import { MANG_XA_HOI } from "./mang-xa-hoi";
import { YOUTUBE_KENH } from "./youtube-kenh";
import { WEBSITE_GA4 } from "./website-ga4";
import { SEO_SEARCH_CONSOLE } from "./seo-search-console";
import type { VerticalId } from "@/lib/verticals/registry";
import { THU_CHI } from "./thu-chi";
import { THUONG_MAI_DIEN_TU } from "./thuong-mai-dien-tu";
import { TON_KHO } from "./ton-kho";
import { GENERATED_TEMPLATES } from "./generated";

/** Một mẫu trong thư viện kèm thông tin chỉ dùng cho giao diện (không thuộc schema của mẫu). */
export interface TemplateEntry {
  template: Template;
  /** Đường dẫn ảnh xem trước (vd `/img/templates/ban-hang.webp`). Bỏ trống = khối màu theo ngành. */
  previewImage?: string;
  /** ID Google Sheet mẫu công khai; có thì hiện nút "Sao chép Sheet mẫu" (link `/copy`). */
  sampleSheetId?: string;
}

/** Dạng một file mẫu do scripts/export-template.mjs xuất ra. */
export const TemplateFile = z.object({
  template: Template,
  previewImage: z.string().optional(),
  sampleSheetId: z.string().optional(),
});

/** Mẫu viết tay, chỉ dùng khi chưa có bản xuất từ editor cùng id. */
const HANDWRITTEN: TemplateEntry[] = [LAI_TUNG_DON, BAN_HANG_DA_KENH, BAN_HANG, THUONG_MAI_DIEN_TU, QUANG_CAO_DA_NEN_TANG, QUANG_CAO_FACEBOOK, YOUTUBE_KENH, MANG_XA_HOI, WEBSITE_GA4, SEO_SEARCH_CONSOLE, TON_KHO, THU_CHI].map((template) => ({ template }));

const exported: TemplateEntry[] = GENERATED_TEMPLATES.map((raw) => TemplateFile.parse(raw));
const exportedIds = new Set(exported.map((e) => e.template.id));

/**
 * Ảnh minh họa của mẫu: `public/img/templates/<id>.webp`, chụp từ chính bản xem trước bằng `npm run shoot:templates`
 * (dashboard thật chạy trên dữ liệu mẫu). Có test bảo đảm mọi mẫu đều có file ảnh.
 */
export const templateImage = (id: string) => `/img/templates/${id}.webp`;

export const TEMPLATES: TemplateEntry[] = [...exported, ...HANDWRITTEN.filter((e) => !exportedIds.has(e.template.id))].map((e) => ({
  ...e,
  previewImage: e.previewImage ?? templateImage(e.template.id),
}));

export const getTemplateEntry = (id: string): TemplateEntry | undefined =>
  TEMPLATES.find((t) => t.template.id === id);

export const templateIndustries = (list: TemplateEntry[] = TEMPLATES): string[] => [
  ...new Set(list.map((t) => t.template.industry)),
];

/** Link của Google để người dùng tạo bản sao Sheet mẫu vào Drive của họ. */
export const sampleSheetCopyUrl = (sheetId: string) =>
  `https://docs.google.com/spreadsheets/d/${encodeURIComponent(sheetId)}/copy`;

/**
 * Mẫu thuộc vertical nào (xem lib/verticals/registry.ts). Mẫu không có trong bảng là mẫu chung, hiện ở mọi nơi.
 * Mẫu mới của một vertical phải được thêm vào đây thì trang chủ vertical mới liệt kê nó.
 */
export const TEMPLATE_VERTICAL: Record<string, VerticalId> = {
  "lai-tung-don": "ecom",
  "ban-hang-da-kenh": "ecom",
  "ban-hang": "ecom",
  "thuong-mai-dien-tu": "ecom",
  "quang-cao-da-nen-tang": "ad",
  "quang-cao-facebook": "ad",
  "youtube-kenh": "social",
  "mang-xa-hoi": "social",
  "website-ga4": "digital",
  "seo-search-console": "digital",
};

export const templatesOfVertical = (v: VerticalId): TemplateEntry[] => TEMPLATES.filter((t) => TEMPLATE_VERTICAL[t.template.id] === v);

/**
 * Mẫu hiện ở thư viện của một subdomain: mẫu của vertical đó + mẫu chung (chưa gắn vertical nào, vd Thu chi, Tồn kho).
 * Host gốc (không có vertical) thấy tất cả. Vertical bán hàng không thấy mẫu quảng cáo/mạng xã hội/website và ngược lại.
 */
export function templatesForHost(v: VerticalId | null): TemplateEntry[] {
  if (!v) return TEMPLATES;
  return TEMPLATES.filter((t) => {
    const owner = TEMPLATE_VERTICAL[t.template.id];
    return owner === undefined || owner === v;
  });
}
