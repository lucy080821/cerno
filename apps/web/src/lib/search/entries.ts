import { NAV, navFor, type NavItem } from "@/lib/shell/nav";
import { isPublishOnly, type VerticalId } from "@/lib/verticals/registry";

/**
 * Danh sách trang và hành động mà ô tìm kiếm gợi ý. `label` là chữ hiện ra (có bản dịch tiếng Anh ở `lib/i18n/en/search.ts`);
 * `keywords` chỉ để KHỚP, không hiển thị: viết không dấu, gồm từ đồng nghĩa và từ tiếng Anh để gõ kiểu nào cũng ra.
 * Hành động ở đây chỉ ĐI TỚI nơi thao tác (không tự làm thay người dùng).
 */
export type SearchKind = "page" | "action";

export interface SearchEntry {
  id: string;
  kind: SearchKind;
  label: string;
  hint?: string;
  href?: string;
  /** Hành động đặc biệt không phải điều hướng. */
  run?: "toggle-lang" | "sign-out";
  keywords: string;
}

/** Từ khoá thêm cho từng trang trong thanh bên (không dấu, có từ đồng nghĩa và tiếng Anh). */
const PAGE_KEYWORDS: Record<string, { hint: string; keywords: string }> = {
  overview: { hint: "Lãi thật, đơn lỗ và việc nên làm trước", keywords: "tong quan trang chu home overview kpi chi so chinh" },
  sources: { hint: "Tải file đơn hàng, nối Google Sheet", keywords: "nguon du lieu data source google sheet excel csv tai file import upload ket noi dong bo" },
  orders: { hint: "Lãi từng đơn, đơn lỗ, đơn hoàn", keywords: "don hang order ma don lai tung don don lo don hoan tra cuu" },
  products: { hint: "Giá vốn, ngành hàng tính phí sàn", keywords: "san pham gia von sku nganh hang cost cogs hoa von phi san" },
  costs: { hint: "Giá vốn, phí sàn, quảng cáo, vận chuyển", keywords: "chi phi cost phi san quang cao ads van chuyen ship shipping fee" },
  dashboards: { hint: "Danh sách và editor dashboard", keywords: "dashboard bieu do chart bao cao editor thiet ke tao dashboard" },
  profit: { hint: "Tiền đi đâu, lãi theo kênh và sản phẩm", keywords: "lai lo loi nhuan profit loss thac nuoc bien lai kenh san pham" },
  returns: { hint: "Tỷ lệ hủy, hoàn trả, phí bị thu", keywords: "hoan huy tra hang return cancel refund ty le huy ty le hoan" },
  ai: { hint: "Trò chuyện với AI về số liệu của bạn", keywords: "hoi ai tro ly chat ai assistant phan tich hoi dap hoi" },
  todos: { hint: "Việc nên làm để tăng lãi", keywords: "viec can lam todo goi y nhac viec hanh dong" },
  alerts: { hint: "Báo khi số liệu vượt ngưỡng hoặc bất thường", keywords: "canh bao alert thong bao nguong bat thuong notification" },
  reports: { hint: "Báo cáo gửi email hằng ngày, tuần, tháng", keywords: "bao cao dinh ky email report hang ngay hang tuan hang thang gui mail" },
  templates: { hint: "Tạo dashboard nhanh từ mẫu theo ngành", keywords: "mau dashboard template theo nganh thu vien mau" },
  sharing: { hint: "Chia sẻ link, mời người, nhúng website", keywords: "chia se nhung embed iframe link moi nguoi share quyen" },
};

const EXTRA_PAGES: SearchEntry[] = [
  { id: "page:account", kind: "page", label: "Tài khoản", hint: "Thông tin, xóa tài khoản và dữ liệu", href: "/account", keywords: "tai khoan account xoa tai khoan dang xuat profile cai dat settings" },
  { id: "page:upgrade", kind: "page", label: "Gói và nâng cấp", hint: "So sánh gói miễn phí và trả phí", href: "/upgrade", keywords: "goi nang cap upgrade plan tra phi mien phi pricing gia" },
  { id: "page:guide", kind: "page", label: "Hướng dẫn sử dụng", hint: "Từng bước dùng ứng dụng này", href: "/guide", keywords: "huong dan su dung guide help tro giup cach dung bat dau tai file mau cot" },
  { id: "page:privacy", kind: "page", label: "Chính sách quyền riêng tư", href: "/privacy", keywords: "chinh sach quyen rieng tu privacy du lieu bao mat" },
  { id: "page:terms", kind: "page", label: "Điều khoản sử dụng", href: "/terms", keywords: "dieu khoan su dung terms dieu kien" },
];

const ACTIONS: SearchEntry[] = [
  { id: "act:import-orders", kind: "action", label: "Tải file đơn hàng Shopee, TikTok Shop", hint: "Đi tới Nguồn dữ liệu", href: "/sources", keywords: "tai file don hang shopee tiktok excel csv xlsx import upload nhap don" },
  { id: "act:connect-sheet", kind: "action", label: "Nối Google Sheet đơn hàng", hint: "Đi tới Nguồn dữ liệu", href: "/sources", keywords: "noi google sheet don hang ket noi sheet dong bo connect" },
  { id: "act:costs", kind: "action", label: "Nhập giá vốn sản phẩm", hint: "Đi tới Sản phẩm và giá vốn", href: "/products", keywords: "nhap gia von san pham cost cogs dan tu excel sku" },
  { id: "act:category", kind: "action", label: "Chọn ngành hàng tính phí sàn", hint: "Đi tới Sản phẩm và giá vốn", href: "/products", keywords: "nganh hang phi san uoc tinh phi co dinh category fee shopee tiktok" },
  { id: "act:ads", kind: "action", label: "Nhập chi phí quảng cáo", hint: "Đi tới Chi phí", href: "/costs", keywords: "chi phi quang cao ads facebook shopee ads tiktok ads nhap file quang cao" },
  { id: "act:ship", kind: "action", label: "Nhập phí vận chuyển shop chịu", hint: "Đi tới Chi phí", href: "/costs", keywords: "phi van chuyen ship shipping shop chiu van chuyen uoc tinh" },
  { id: "act:manual-fee", kind: "action", label: "Nhập phí sàn Lazada, Tiki", hint: "Đi tới Chi phí", href: "/costs", keywords: "phi san lazada tiki tu nhap hoa hong phi thanh toan" },
  { id: "act:template", kind: "action", label: "Tạo dashboard từ mẫu theo ngành", hint: "Đi tới Mẫu dashboard", href: "/templates", keywords: "tao dashboard tu mau template theo nganh ban hang thuong mai dien tu" },
  { id: "act:new-dashboard", kind: "action", label: "Tạo dashboard trống", hint: "Đi tới Dashboard", href: "/dashboards", keywords: "tao dashboard moi trong new dashboard blank" },
  { id: "act:alert", kind: "action", label: "Tạo cảnh báo khi số liệu bất thường", hint: "Đi tới Cảnh báo", href: "/alerts", keywords: "tao canh bao nguong bat thuong bao khi alert doanh thu giam" },
  { id: "act:report", kind: "action", label: "Đặt báo cáo gửi email định kỳ", hint: "Đi tới Báo cáo định kỳ", href: "/reports", keywords: "dat bao cao email dinh ky hang tuan hang ngay schedule report" },
  { id: "act:share", kind: "action", label: "Mời người cùng xem dashboard", hint: "Đi tới Chia sẻ và nhúng", href: "/sharing", keywords: "moi nguoi cung xem chia se dashboard link nhung embed invite" },
  { id: "act:loss", kind: "action", label: "Xem các đơn đang lỗ", hint: "Đi tới Đơn hàng", href: "/orders?filter=loss", keywords: "don lo don dang lo don thua lo loss orders" },
  { id: "act:missing", kind: "action", label: "Xem đơn thiếu giá vốn", hint: "Đi tới Đơn hàng", href: "/orders?filter=missing", keywords: "don thieu gia von chua nhap gia von missing cost" },
  { id: "act:returns", kind: "action", label: "Xem đơn hoàn trả", hint: "Đi tới Đơn hàng", href: "/orders?filter=return", keywords: "don hoan tra tra hang hoan tien return refund" },
  { id: "act:thin", kind: "action", label: "Xem đơn lãi mỏng", hint: "Đi tới Đơn hàng", href: "/orders?filter=thin", keywords: "don lai mong bien lai thap thin margin" },
  { id: "act:lang", kind: "action", label: "Đổi ngôn ngữ Việt / English", run: "toggle-lang", keywords: "doi ngon ngu tieng viet tieng anh english vietnamese language lang vi en" },
  { id: "act:signout", kind: "action", label: "Đăng xuất", run: "sign-out", keywords: "dang xuat thoat logout sign out" },
];

export const SEARCH_ENTRIES: SearchEntry[] = [
  ...NAV.filter((n): n is NavItem => "href" in n).map<SearchEntry>((n) => ({
    id: `page:${n.key}`,
    kind: "page",
    label: n.label,
    hint: PAGE_KEYWORDS[n.key]?.hint,
    href: n.href,
    keywords: PAGE_KEYWORDS[n.key]?.keywords ?? "",
  })),
  ...EXTRA_PAGES,
  ...ACTIONS,
];

// ---------------------------------------------------------------------------------------------------------------------
// Theo subdomain: quảng cáo, mạng xã hội, website và SEO có trang và lối tắt riêng (không có đơn hàng, lãi lỗ, giá vốn...).

type NonEcom = Exclude<VerticalId, "ecom">;

/** Mô tả và từ khoá của các trang trong menu riêng của từng subdomain (ghi đè bản của bán hàng). */
const VERTICAL_PAGE: Record<NonEcom, Record<string, { hint: string; keywords: string }>> = {
  ad: {
    home: { hint: "Tiền thất thoát, nên dồn ngân sách đâu, ước lượng kết quả", keywords: "trang chu home tong quan phan tich chi tieu quang cao tien that thoat lang phi dan ngan sach roas cpa uoc luong ngan sach chi bao nhieu thu ve bao nhieu uom du doan" },
    sources: { hint: "Tải báo cáo Meta, Google, TikTok, Shopee Ads", keywords: "bao cao quang cao nguon du lieu meta facebook google tiktok shopee ads tai file csv excel import" },
    todos: { hint: "Chiến dịch cần xử lý: không ra đơn, lỗ, CPA tăng", keywords: "viec can lam todo viec can toi uu chien dich khong ra don lo roas cpa tang ctr thap goi y" },
    dashboards: { hint: "Dashboard chi phí, CTR, CPA, ROAS", keywords: "dashboard hieu qua quang cao chi phi ctr cpa roas bieu do" },
    ai: { hint: "Hỏi AI về chiến dịch và ngân sách", keywords: "hoi ai quang cao chien dich ngan sach roas cpa phan tich" },
    alerts: { hint: "Báo khi chi phí tăng hoặc ROAS tụt", keywords: "canh bao chi tieu chi phi tang roas giam cpa tang nguong" },
    reports: { hint: "Báo cáo email gửi khách hoặc đội", keywords: "bao cao gui khach email dinh ky hang tuan agency" },
    templates: { hint: "Mẫu dashboard quảng cáo đa nền tảng", keywords: "mau bao cao quang cao template meta google tiktok shopee" },
    sharing: { hint: "Chia sẻ link, nhúng, mời khách xem", keywords: "chia se nhung embed link moi khach hang" },
  },
  social: {
    publish: { hint: "Đăng video lên Facebook, YouTube, TikTok, Instagram, LinkedIn cùng lúc hoặc hẹn giờ", keywords: "dang bai len lich hen gio reels shorts tiktok youtube facebook instagram linkedin video dai video caption dang video thu vien video publish schedule" },
    home: { hint: "Xu hướng, nội dung hiệu quả, nên đăng khi nào", keywords: "trang chu home tong quan phan tich kenh insight xu huong noi dung hieu qua gio dang ngay dang tang truong video tot nhat so sanh nen tang" },
    sources: { hint: "Kết nối YouTube Analytics, tải số liệu Facebook, TikTok", keywords: "kenh so lieu nguon du lieu youtube facebook tiktok instagram ket noi tai file" },
    todos: { hint: "Việc nên làm: mất người theo dõi, tương tác giảm", keywords: "viec can lam todo cho kenh nguoi theo doi tuong tac giam tiep can dang bai goi y" },
    dashboards: { hint: "Dashboard kênh, video, tương tác", keywords: "dashboard kenh video tuong tac luot xem bieu do" },
    ai: { hint: "Hỏi AI về video, nội dung, tăng trưởng", keywords: "hoi ai noi dung video tang truong tuong tac phan tich" },
    alerts: { hint: "Báo khi tương tác hoặc tiếp cận giảm", keywords: "canh bao tuong tac tiep can giam nguoi theo doi nguong" },
    reports: { hint: "Báo cáo tuần gửi email", keywords: "bao cao tuan email dinh ky gui doi" },
    templates: { hint: "Mẫu dashboard kênh YouTube, mạng xã hội", keywords: "mau dashboard kenh youtube mang xa hoi template" },
    sharing: { hint: "Chia sẻ dashboard với đội", keywords: "chia se doi nhom link nhung embed moi" },
  },
  digital: {
    home: { hint: "Nguồn đáng đầu tư, trang mất khách, từ khoá đẩy lên top", keywords: "trang chu home tong quan phan tich website seo nguon truy cap trang mat khach thoat tu khoa top 5 co hoi luot nhap them ctr thap ga4 search console" },
    sources: { hint: "Tải báo cáo Google Analytics 4, Search Console", keywords: "nguon du lieu ga4 google analytics search console tai bao cao csv excel import" },
    todos: { hint: "Việc cải thiện: truy cập giảm, từ khóa đáng đẩy", keywords: "viec can lam todo seo cai thien luot truy cap giam ty le thoat tu khoa trang 1 goi y" },
    dashboards: { hint: "Dashboard lượt truy cập, từ khóa, chuyển đổi", keywords: "dashboard website luot truy cap tu khoa chuyen doi bieu do" },
    ai: { hint: "Hỏi AI về lượt truy cập và từ khóa", keywords: "hoi ai luot truy cap tu khoa seo phan tich traffic" },
    alerts: { hint: "Báo khi lượt truy cập hoặc nhấp giảm", keywords: "canh bao luot truy cap traffic giam nhap chuot nguong" },
    reports: { hint: "Báo cáo hằng tuần gửi email", keywords: "bao cao hang tuan email dinh ky khach hang" },
    templates: { hint: "Mẫu dashboard website (GA4) và SEO", keywords: "mau website ga4 seo search console template" },
    sharing: { hint: "Chia sẻ dashboard với khách hàng", keywords: "chia se khach hang link nhung embed moi" },
  },
};

/** Hành động riêng của từng subdomain (chỉ đi tới nơi thao tác). */
const VERTICAL_ACTIONS: Record<NonEcom, SearchEntry[]> = {
  ad: [
    { id: "act:ad-upload", kind: "action", label: "Tải báo cáo quảng cáo Meta, Google, TikTok, Shopee Ads", hint: "Đi tới Báo cáo đã tải", href: "/sources", keywords: "tai bao cao quang cao meta google tiktok shopee ads facebook ads import upload csv xlsx" },
    { id: "act:ad-template", kind: "action", label: "Tạo dashboard quảng cáo từ mẫu", hint: "Đi tới Mẫu báo cáo quảng cáo", href: "/templates", keywords: "tao dashboard quang cao tu mau template roas cpa ctr" },
  ],
  social: [
    { id: "act:so-youtube", kind: "action", label: "Kết nối YouTube Analytics", hint: "Đi tới Kênh và số liệu", href: "/sources", keywords: "ket noi kenh youtube analytics lay so lieu video" },
    { id: "act:so-upload", kind: "action", label: "Tải số liệu Facebook, TikTok, Instagram", hint: "Đi tới Kênh và số liệu", href: "/sources", keywords: "tai so lieu facebook tiktok instagram meta business suite tiktok studio csv xlsx" },
    { id: "act:so-template", kind: "action", label: "Tạo dashboard kênh từ mẫu", hint: "Đi tới Mẫu dashboard kênh", href: "/templates", keywords: "tao dashboard kenh tu mau youtube mang xa hoi template" },
  ],
  digital: [
    { id: "act:web-ga4", kind: "action", label: "Tải báo cáo Google Analytics 4", hint: "Đi tới GA4 và Search Console", href: "/sources", keywords: "tai bao cao ga4 google analytics luot truy cap nguon truy cap csv xlsx" },
    { id: "act:web-gsc", kind: "action", label: "Tải báo cáo Search Console", hint: "Đi tới GA4 và Search Console", href: "/sources", keywords: "tai bao cao search console hieu suat tu khoa nhap chuot hien thi vi tri seo" },
    { id: "act:web-template", kind: "action", label: "Tạo dashboard website hoặc SEO từ mẫu", hint: "Đi tới Mẫu website và SEO", href: "/templates", keywords: "tao dashboard website seo tu mau template ga4 search console" },
  ],
};

/** Hành động dùng chung của mọi subdomain (không dính tới đơn hàng). */
const SHARED_ACTION_IDS = ["act:new-dashboard", "act:alert", "act:report", "act:share", "act:lang", "act:signout"];

/** Subdomain đang chỉ còn Đăng bài (PUBLISH_ONLY): chỉ có trang đó, tài khoản, đổi ngôn ngữ và đăng xuất. */
const PUBLISH_ONLY_ENTRIES: Partial<Record<NonEcom, SearchEntry[]>> = {
  social: [
    { id: "page:publish", kind: "page", label: "Đăng bài", hint: VERTICAL_PAGE.social.publish!.hint, href: "/publish", keywords: VERTICAL_PAGE.social.publish!.keywords },
    { id: "page:edit", kind: "page", label: "Sửa video", hint: "Cắt, ghép, thêm chữ và xoá khoảng lặng cho video trong thư viện hoặc video mới", href: "/edit", keywords: "sua video edit cat ghep chu khoang lang trim cut join text silence bien tap" },
    { id: "page:ai", kind: "page", label: "Hỏi AI về media", hint: "Hỏi về video, lịch đăng và kết quả bài đăng", href: "/ai", keywords: "hoi ai tro ly chat video lich dang bai dang trang thai ket qua luot xem media ai assistant" },
    { id: "page:settings", kind: "page", label: "Cài đặt", hint: "Giờ đăng, AI và thương hiệu, email báo, gói, tài khoản", href: "/settings", keywords: "cai dat settings giao dien toi sang ngon ngu gio dang uu thich ai key thuong hieu giong van hashtag thong bao email goi dung luong tai khoan account xoa tai khoan dark mode brand" },
    ...["act:lang", "act:signout"].map((id) => ACTIONS.find((a) => a.id === id)!),
  ],
};

/** Mục tìm kiếm của một subdomain: bán hàng/host gốc dùng đầy đủ; các subdomain khác chỉ có trang trong menu của chúng, lối tắt riêng và lối tắt chung. */
export function entriesFor(vertical: VerticalId | null | undefined): SearchEntry[] {
  if (!vertical || vertical === "ecom") return SEARCH_ENTRIES;
  if (isPublishOnly(vertical)) return PUBLISH_ONLY_ENTRIES[vertical as NonEcom] ?? [];
  const overrides = VERTICAL_PAGE[vertical];
  const pages = navFor(vertical)
    .filter((n): n is NavItem => "href" in n)
    .map<SearchEntry>((n) => ({ id: `page:${n.key}`, kind: "page", label: n.label, hint: overrides[n.key]?.hint, href: n.href, keywords: overrides[n.key]?.keywords ?? "" }));
  const shared = SHARED_ACTION_IDS.map((id) => ACTIONS.find((a) => a.id === id)).filter((e): e is SearchEntry => !!e);
  return [...pages, ...EXTRA_PAGES, ...VERTICAL_ACTIONS[vertical], ...shared];
}

/** Gợi ý khi chưa gõ gì: trang chủ, việc cần làm, dashboard, Hỏi AI và lối tắt đầu tiên của subdomain. */
export function suggestedIdsFor(vertical: VerticalId | null | undefined): string[] {
  if (!vertical || vertical === "ecom") return ["page:overview", "page:profit", "page:orders", "page:products", "page:ai", "act:import-orders"];
  if (isPublishOnly(vertical)) return ["page:publish", "page:edit", "page:ai"];
  return ["page:home", "page:todos", "page:dashboards", "page:ai", VERTICAL_ACTIONS[vertical][0]!.id];
}

/** Dòng chữ gợi ý trong ô tìm kiếm theo subdomain. */
export function searchPlaceholder(vertical: VerticalId | null | undefined): string {
  if (vertical === "ad") return "Tìm trang, tính năng, dashboard, báo cáo quảng cáo…";
  if (isPublishOnly(vertical)) return "Tìm trang hoặc tính năng…";
  if (vertical === "social") return "Tìm trang, tính năng, dashboard, kênh, video…";
  if (vertical === "digital") return "Tìm trang, tính năng, dashboard, website, từ khóa…";
  return "Tìm trang, tính năng, dashboard, sản phẩm, mã đơn…";
}
