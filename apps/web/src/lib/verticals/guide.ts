import type { VerticalId } from "./registry";

/**
 * Nội dung trang hướng dẫn riêng của từng subdomain (`/guide` đọc host để chọn). Chỉ tiếng Việt như trang hướng dẫn chung
 * (nằm trong IGNORE của test độ phủ i18n). Ảnh nằm ở public/img/guide; test guide.test.ts kiểm mọi ảnh được nhắc tới đều có file.
 * Tên cột lấy đúng nhãn các vai của mẫu dashboard (content/templates) để người dùng đặt tên cột trong file là Cerno tự nhận.
 */
export interface GuideStep {
  title: string;
  /** Mỗi phần tử là một đoạn; `**đậm**` được vẽ thành chữ đậm. */
  body: string[];
  /** Tên file ảnh (không đuôi) trong public/img/guide. */
  image?: { name: string; alt: string };
}

export interface GuideColumns {
  /** Mẫu dashboard mà bảng cột này thuộc về. */
  template: string;
  /** [tên cột, bắt buộc?, ý nghĩa] */
  rows: [name: string, required: boolean, meaning: string][];
}

export interface VerticalGuide {
  title: string;
  lead: string;
  steps: GuideStep[];
  columns: GuideColumns[];
  /** Trang Phân tích (mục đầu thanh bên) cho bạn biết điều gì. */
  insightsTitle: string;
  insights: string[];
  faq: { q: string; a: string }[];
}

const SHARE_STEP: GuideStep = {
  title: "Chia sẻ, đặt báo cáo email và cảnh báo",
  body: [
    "Vào **Chia sẻ** để lấy link xem, mã nhúng hoặc mời người khác theo email. Vào **Báo cáo** để đặt email gửi định kỳ (hằng tuần hoặc hằng tháng) và **Cảnh báo** để được báo khi số liệu vượt ngưỡng hoặc bất thường.",
  ],
  image: { name: "07-chia-se-bao-cao", alt: "Chia sẻ, báo cáo định kỳ và cảnh báo" },
};

export const VERTICAL_GUIDE: Record<VerticalId, VerticalGuide> = {
  ecom: {
    title: "Hướng dẫn: Bán hàng (Shopee, TikTok Shop, Lazada, Facebook)",
    lead: "Cerno gộp file đơn hàng của các sàn thành một bảng, rồi tính lãi thật của từng đơn: doanh thu trừ phí sàn, giá vốn, vận chuyển và quảng cáo. Làm theo 5 bước dưới đây.",
    steps: [
      {
        title: "Bước 1. Tải file đơn hàng",
        body: [
          "Vào **Nguồn dữ liệu**, bấm **Tải file đơn hàng**. Xuất file đơn từ Shopee, TikTok Shop hoặc sổ tự ghi (Excel, CSV; tối đa 10 MB). Cerno tự nhận ra sàn và các cột, cho bạn xem trước và chỉnh lại nếu cần trước khi bấm Nhập dữ liệu.",
          "Không muốn tải file? Bấm **Nối Google Sheet đơn hàng**: Sheet được đọc định kỳ và tự cập nhật. Mỗi kênh chỉ dùng một cách: tải file hoặc nối Sheet.",
          "Cerno không đọc hay lưu tên, số điện thoại, địa chỉ người mua. File gốc cũng không được lưu, chỉ các cột đơn hàng cần để tính lãi.",
        ],
      },
      {
        title: "Bước 2. Nhập giá vốn",
        body: [
          "Vào **Sản phẩm và giá vốn**. Gõ giá vốn từng sản phẩm hoặc **dán từ Excel** (hai cột: SKU và giá vốn). Giá vốn nhập cho mã gốc (AO-001) áp dụng cho mọi biến thể (AO-001-AE).",
          "Đơn nào còn sản phẩm thiếu giá vốn sẽ hiện “chưa tính được lãi”, không bị coi là lãi 100%.",
        ],
      },
      {
        title: "Bước 3. Thêm chi phí chưa có trong file",
        body: [
          "Ở trang **Chi phí**: tải báo cáo chi phí quảng cáo theo ngày, nhập mức phí vận chuyển shop chịu trung bình mỗi đơn, và phí sàn Lazada, Tiki nếu bạn tự biết mức phí.",
          "Ở **Sản phẩm và giá vốn** bạn có thể bật **ước tính phí sàn** (Shopee, TikTok Shop) cho các đơn mà file không ghi phí: chọn loại shop và ngành hàng, hoặc để Cerno tự nhận diện, hoặc nhờ AI phân ngành hàng loạt.",
        ],
      },
      {
        title: "Bước 4. Đọc số liệu",
        body: [
          "**Tổng quan** cho thấy lãi thật, biên lãi và việc nên làm trước. **Lãi lỗ** chia lãi theo ngày, kênh, sản phẩm và cho biết tiền đi đâu. **Đơn hàng** liệt kê lãi từng đơn (lọc đơn lỗ, thiếu giá vốn, hoàn trả). **Hoàn và hủy** cho thấy tiền mất vì đơn hoàn. Thanh chọn thời gian ở đầu trang áp cho các trang này.",
        ],
      },
      {
        title: "Bước 5. Xử lý việc cần làm và thử thay đổi",
        body: [
          "**Việc cần làm** gợi ý việc có tiền: nhập giá vốn còn thiếu, sản phẩm đang lỗ, quảng cáo ăn hết lãi. Bấm **Thử xem nếu…** để mô phỏng đổi giá, giá vốn hoặc quảng cáo; làm thật rồi thì bấm Đã làm, Cerno so lãi trước và sau để bạn biết có hiệu quả không.",
        ],
      },
      SHARE_STEP,
    ],
    columns: [],
    insightsTitle: "Tổng quan cho bạn biết gì",
    insights: [
      "Lãi thật sau phí sàn, giá vốn, vận chuyển, quảng cáo (không chỉ doanh thu).",
      "Sản phẩm và đơn đang lỗ, lý do lỗ (hoàn trả, giảm giá, quảng cáo, giá vốn).",
      "Giá hòa vốn và giá cần bán để đạt biên lãi mong muốn.",
    ],
    faq: [
      { q: "Tại sao có đơn “chưa tính được lãi”?", a: "Đơn có ít nhất một sản phẩm chưa có giá vốn. Nhập giá vốn ở trang Sản phẩm và giá vốn, lãi sẽ tự được tính lại." },
      { q: "Phí sàn trên Cerno có đúng từng đồng không?", a: "Nếu file đơn có cột phí thì dùng đúng số đó. Nếu không, Cerno chỉ ước tính theo biểu phí công bố của sàn và ghi rõ dấu “≈”." },
      { q: "Tải file mới có làm mất dữ liệu cũ không?", a: "File có mã đơn thì đơn trùng được cập nhật, đơn khác giữ nguyên. Kênh khác không bị ảnh hưởng." },
    ],
  },

  ad: {
    title: "Hướng dẫn: Quảng cáo (Meta, Google, TikTok, Shopee Ads)",
    lead: "Cerno gộp báo cáo quảng cáo của nhiều nền tảng để bạn thấy chi phí, CTR, CPA và ROAS, tiền đang thất thoát ở đâu và nên dồn ngân sách vào đâu. Làm theo 5 bước.",
    steps: [
      {
        title: "Bước 1. Xuất báo cáo từ nền tảng quảng cáo",
        body: [
          "Xuất báo cáo **chia theo Ngày** và **theo Chiến dịch** dạng CSV hoặc Excel: Meta Ads (Facebook, Instagram), Google Ads, TikTok Ads, Shopee Ads (Kênh Người Bán). Cerno nhận nhiều tên cột thường gặp như “Amount spent”, “Số tiền đã chi tiêu”, “Clicks”.",
          "Mỗi nền tảng xuất một file riêng. Muốn so sánh nền tảng, thêm cột **Nền tảng** (Meta, Google, TikTok, Shopee) rồi dán các báo cáo nối tiếp nhau trong cùng một bảng, hoặc tải mỗi file thành một nguồn riêng.",
        ],
        image: { name: "02-file-mau", alt: "Tải file Excel mẫu và điền dữ liệu" },
      },
      {
        title: "Bước 2. Tải báo cáo lên",
        body: [
          "Vào **Báo cáo đã tải**, bấm **Tải file dữ liệu** ở thẻ “File CSV/Excel bất kỳ”. Cerno đọc file, nhận diện kiểu cột (Ngày, Số, Chữ) và cho xem trước. Chưa có gì được lưu cho tới khi bạn bấm **Lưu dữ liệu**.",
          "Có báo cáo mới? Ở danh sách nguồn bấm **Thay bằng file mới**: toàn bộ dòng cũ được thay, dashboard và phân tích tự cập nhật.",
        ],
        image: { name: "03-tai-du-lieu", alt: "Tải file dữ liệu và xem trước kiểu cột" },
      },
      {
        title: "Bước 3. Xem Phân tích chi tiêu",
        body: [
          "Mục đầu thanh bên, **Phân tích chi tiêu**, tự rút ra từ báo cáo của bạn: chiến dịch đang đốt tiền mà không ra chuyển đổi, nên chuyển bao nhiêu ngân sách từ chiến dịch kém sang chiến dịch tốt, nền tảng nào hiệu quả hơn, quảng cáo nào bắt đầu mỏi (CTR tụt).",
          "Ô **ước lượng theo ngân sách** cho bạn nhập số tiền và số ngày để xem khoảng doanh thu có thể thu về. Đây là ước tính từ lịch sử của chính bạn, không phải cam kết.",
        ],
      },
      {
        title: "Bước 4. Tạo dashboard từ mẫu",
        body: [
          "Vào **Mẫu báo cáo quảng cáo**, chọn mẫu “Quảng cáo đa nền tảng” và nguồn vừa tải. Nếu dùng đúng tên cột bên dưới, mọi cột tự khớp; không thì Cerno đoán trước và bạn chỉnh bằng danh sách chọn.",
        ],
        image: { name: "05a-dashboard-quang-cao", alt: "Dashboard quảng cáo đa nền tảng" },
      },
      {
        title: "Bước 5. Làm theo Việc cần tối ưu",
        body: [
          "**Việc cần tối ưu** liệt kê chiến dịch cần xử lý: chi nhiều không ra kết quả, thu về chưa bù chi (ROAS dưới 1), CPA tăng, CTR thấp. Mỗi việc kèm số liệu cụ thể. Làm xong thì bấm Đã xong.",
          "Tải báo cáo mới mỗi tuần: gợi ý so sánh tuần cuối với tuần trước tính từ ngày mới nhất trong dữ liệu.",
        ],
      },
      SHARE_STEP,
    ],
    columns: [
      {
        template: "Mẫu “Quảng cáo đa nền tảng”",
        rows: [
          ["Ngày", true, "Ngày chạy quảng cáo (2026-03-05 hoặc 05/03/2026)."],
          ["Chiến dịch", true, "Tên chiến dịch."],
          ["Chi phí", true, "Số tiền đã chi trong ngày."],
          ["Nền tảng", false, "Meta, Google, TikTok, Shopee… để so sánh giữa các nền tảng."],
          ["Lượt hiển thị", false, "Để tính CTR và CPM."],
          ["Lượt nhấp", false, "Để tính CTR và CPC."],
          ["Lượt chuyển đổi", false, "Đơn hoặc kết quả; để tính CPA."],
          ["Doanh thu từ quảng cáo", false, "Giá trị chuyển đổi; để tính ROAS."],
        ],
      },
    ],
    insightsTitle: "Phân tích chi tiêu cho bạn biết gì",
    insights: [
      "Số tiền đang thất thoát vào chiến dịch không ra kết quả hoặc thu về ít hơn chi.",
      "Gợi ý dồn ngân sách từ chiến dịch kém sang chiến dịch tốt, kèm lãi ước tính (đã chiết khấu vì hiệu quả giảm khi tăng ngân sách).",
      "So sánh nền tảng theo ROAS và CPA, ngày trong tuần hiệu quả nhất, dấu hiệu quảng cáo mỏi.",
      "Thiếu cột doanh thu hoặc chuyển đổi thì Cerno nói thẳng thay vì bịa ROAS hay CPA.",
    ],
    faq: [
      { q: "Chi phí quảng cáo có vào lãi từng đơn không?", a: "Có, nhưng ở ứng dụng Bán hàng: tải báo cáo chi phí theo ngày ở trang Chi phí, Cerno chia cho các đơn trong ngày. Ứng dụng Quảng cáo dùng để phân tích chiến dịch." },
      { q: "File của tôi không có cột chuyển đổi hay doanh thu?", a: "Vẫn dùng được: Cerno chỉ hiện các biểu đồ và nhận định có đủ dữ liệu, các phần cần cột đó sẽ được bỏ qua kèm ghi chú." },
      { q: "Các nền tảng gộp chung có sai số liệu không?", a: "Cerno tính CPA, ROAS, CTR từ tổng (tổng chi chia tổng kết quả), không lấy trung bình các tỷ lệ, nên số khớp khi bạn lọc theo nền tảng." },
    ],
  },

  social: {
    title: "Hướng dẫn: Mạng xã hội (YouTube, Facebook, TikTok, Instagram)",
    lead: "Cerno theo dõi tăng trưởng, tiếp cận, tương tác và cho biết nội dung nào đang hiệu quả, nên đăng khi nào. Làm theo 5 bước.",
    steps: [
      {
        title: "Bước 1. Đưa số liệu kênh vào Cerno",
        body: [
          "**YouTube**: ở **Kênh và số liệu** bấm **Kết nối YouTube Analytics**, đăng nhập Google (chỉ đọc) và chọn kênh. Cerno lấy số liệu riêng của chủ kênh (thời gian xem, người đăng ký mới và mất, nguồn truy cập, từng video) và tự cập nhật mỗi ngày. Không muốn đăng nhập thì xuất bảng video từ YouTube Studio rồi tải file lên.",
          "**Facebook, Instagram, TikTok**: xuất số liệu theo ngày (hoặc theo video) từ Meta Business Suite hoặc TikTok Studio dạng CSV hoặc Excel rồi tải lên.",
          "Nhiều nền tảng thì thêm cột **Nền tảng** vào file để so sánh trên cùng một dashboard.",
        ],
        image: { name: "03-tai-du-lieu", alt: "Tải file dữ liệu và xem trước kiểu cột" },
      },
      {
        title: "Bước 2. Xem Phân tích kênh",
        body: [
          "Mục đầu thanh bên, **Phân tích kênh**, rút ra từ số liệu của bạn: xu hướng gần đây, video trúng so với mức bình thường của kênh, độ dài và ngày đăng hiệu quả, kiểu tiêu đề và chủ đề đang chạy tốt, kênh phụ thuộc vào vài video hay đều.",
          "Mọi nhận định là **tương quan trong dữ liệu của bạn**, không phải nguyên nhân chắc chắn. Mỗi nhận định kèm “Nên thử” để bạn kiểm chứng bằng vài video tiếp theo.",
        ],
      },
      {
        title: "Bước 3. Tạo dashboard từ mẫu",
        body: [
          "Vào **Mẫu dashboard kênh**, chọn mẫu “Kênh YouTube” (từ bảng video) hoặc “Mạng xã hội” (số liệu theo ngày và nền tảng) và nguồn vừa nối. Tên cột trùng bảng bên dưới thì tự khớp.",
        ],
        image: { name: "05b-dashboard-mang-xa-hoi", alt: "Dashboard kênh YouTube" },
      },
      {
        title: "Bước 4. Hỏi AI về nội dung",
        body: [
          "Ở **Hỏi AI về nội dung**, hỏi ví dụ “Video nào đang kéo cả kênh?”, “Tiêu đề dạng nào hiệu quả hơn?”, “Nên đăng vào thứ mấy?”. AI dùng đúng số liệu của Phân tích kênh nên không tự bịa số.",
        ],
      },
      {
        title: "Bước 5. Làm theo Việc cần làm cho kênh",
        body: [
          "**Việc cần làm cho kênh** nhắc khi mất người theo dõi, tiếp cận hoặc tương tác giảm, lâu chưa đăng bài, video mới kém hơn mức thường. Báo cáo tuần gửi email giúp bạn không phải mở app mỗi ngày.",
        ],
      },
      SHARE_STEP,
    ],
    columns: [
      {
        template: "Mẫu “Kênh YouTube” (bảng video)",
        rows: [
          ["Tiêu đề video", true, "Tên video."],
          ["Ngày đăng", true, "Ngày đăng video."],
          ["Lượt xem", true, "Tổng lượt xem."],
          ["Lượt thích", false, "Bỏ trống nếu bị ẩn."],
          ["Bình luận", false, "Số bình luận."],
          ["Thời lượng (giây)", false, "Để phân tích độ dài tối ưu."],
          ["Người đăng ký mới", false, "Người đăng ký có được từ video."],
        ],
      },
      {
        template: "Mẫu “Mạng xã hội” (theo ngày)",
        rows: [
          ["Ngày", true, "Ngày của số liệu."],
          ["Nền tảng", true, "Facebook, TikTok, Instagram, YouTube…"],
          ["Lượt tiếp cận", true, "Số người thấy nội dung."],
          ["Lượt tương tác", true, "Thích, bình luận, chia sẻ…"],
          ["Người theo dõi mới", false, "Tăng trưởng người theo dõi."],
          ["Lượt xem", false, "Lượt xem nội dung."],
          ["Số bài đăng", false, "Số bài trong ngày."],
        ],
      },
    ],
    insightsTitle: "Phân tích kênh cho bạn biết gì",
    insights: [
      "Xu hướng gần đây và video “trúng” so với mức bình thường (so trung vị, không bị kéo lệch bởi vài video viral).",
      "Độ dài, thứ đăng, kiểu tiêu đề, chủ đề đang hiệu quả (cần đủ số video; video mới đăng dưới 21 ngày chưa được tính vì chưa chín).",
      "So sánh nền tảng và ngày tăng vọt bất thường khi bạn tải số liệu theo ngày.",
    ],
    faq: [
      { q: "YouTube công khai khác YouTube Analytics ở đâu?", a: "Số liệu công khai không có người đăng ký mới theo ngày hay nguồn truy cập. Kết nối YouTube Analytics (chỉ đọc) mới có số liệu riêng của chủ kênh." },
      { q: "Vì sao Cerno chưa nhận định so sánh cho kênh của tôi?", a: "Cần ít nhất khoảng 8 video đã đăng từ 21 ngày trở lên. Ít hơn thì Cerno chỉ hiện số liệu và ghi chú vì sao chưa kết luận." },
      { q: "Nhận định có phải nguyên nhân không?", a: "Không. Đó là điều đi cùng với kết quả tốt trong dữ liệu của bạn; hãy thử trên vài video để kiểm chứng." },
    ],
  },

  digital: {
    title: "Hướng dẫn: Website và SEO (Google Analytics 4, Search Console)",
    lead: "Cerno gộp báo cáo Google Analytics 4 và Search Console để thấy lượt truy cập, nguồn mang khách, trang mất khách và từ khóa đáng đẩy lên top. Làm theo 5 bước.",
    steps: [
      {
        title: "Bước 1. Xuất báo cáo",
        body: [
          "**Google Analytics 4**: tải báo cáo (hoặc Khám phá) có chiều **Ngày** và **Nguồn truy cập**, thêm **Trang** nếu muốn biết trang nào mất khách; dạng CSV hoặc Excel.",
          "**Search Console**: xuất báo cáo **Hiệu suất** (Excel). Sheet Ngày dùng được ngay; muốn xem từ khóa theo ngày hãy xuất qua Looker Studio hoặc BigQuery.",
          "Email marketing cũng dùng được: xuất báo cáo chiến dịch (lượt gửi, mở, nhấp) thành CSV rồi tải lên như dữ liệu bất kỳ.",
        ],
        image: { name: "02-file-mau", alt: "Tải file Excel mẫu và điền dữ liệu" },
      },
      {
        title: "Bước 2. Tải lên Cerno",
        body: [
          "Vào **GA4 và Search Console**, bấm **Tải file dữ liệu**. Cerno đọc file, nhận diện kiểu cột và cho bạn xem trước, chỉ lưu khi bạn bấm **Lưu dữ liệu**. Mỗi báo cáo là một nguồn riêng. Có báo cáo mới thì bấm **Thay bằng file mới**.",
        ],
        image: { name: "03-tai-du-lieu", alt: "Tải file dữ liệu và xem trước kiểu cột" },
      },
      {
        title: "Bước 3. Xem Phân tích website và SEO",
        body: [
          "Mục đầu thanh bên cho biết: truy cập tăng mà chuyển đổi giảm, nguồn nhỏ nhưng mang khách chất lượng (nên đầu tư thêm), nguồn đông mà yếu, trang có tỷ lệ thoát cao hơn bình thường, từ khóa đang ở vị trí 7–20 nên đẩy lên top 5, từ khóa đã lên trang 1 nhưng CTR thấp.",
          "Con số “có thể thêm” là ước tính theo đường cong CTR phổ biến và đã chiết khấu, không phải cam kết thứ hạng.",
        ],
      },
      {
        title: "Bước 4. Tạo dashboard từ mẫu",
        body: [
          "Vào **Mẫu website và SEO**, chọn “Website (Google Analytics 4)” hoặc “SEO (Search Console)” và nguồn tương ứng. Tên cột trùng bảng bên dưới thì tự khớp.",
        ],
        image: { name: "05c-dashboard-website", alt: "Dashboard website Google Analytics 4" },
      },
      {
        title: "Bước 5. Làm theo Việc cần làm SEO",
        body: [
          "**Việc cần làm SEO** nhắc khi lượt truy cập hoặc chuyển đổi giảm, tỷ lệ thoát tăng, một nguồn truy cập tụt, từ khóa đáng đẩy hoặc CTR thấp. Báo cáo email hằng tuần giúp bạn và khách hàng theo dõi mà không cần mở app.",
        ],
      },
      SHARE_STEP,
    ],
    columns: [
      {
        template: "Mẫu “Website (Google Analytics 4)”",
        rows: [
          ["Ngày", true, "Ngày của số liệu."],
          ["Lượt truy cập", true, "Phiên truy cập."],
          ["Nguồn truy cập", false, "Organic, Direct, Social, Paid…"],
          ["Trang", false, "Trang đích; để biết trang nào mất khách."],
          ["Người dùng", false, "Số người dùng."],
          ["Lượt xem trang", false, "Số lượt xem trang."],
          ["Tỷ lệ thoát (%)", false, "Tính có trọng số theo lượt truy cập."],
          ["Chuyển đổi", false, "Số chuyển đổi."],
          ["Doanh thu", false, "Doanh thu nếu có."],
        ],
      },
      {
        template: "Mẫu “SEO (Search Console)”",
        rows: [
          ["Ngày", true, "Ngày của số liệu."],
          ["Lượt nhấp", true, "Số lượt nhấp từ kết quả tìm kiếm."],
          ["Lượt hiển thị", true, "Số lần hiển thị trên kết quả tìm kiếm."],
          ["Từ khóa", false, "Truy vấn tìm kiếm."],
          ["Trang", false, "Trang xuất hiện trên kết quả."],
          ["Vị trí trung bình", false, "Thứ hạng trung bình (tính có trọng số)."],
        ],
      },
    ],
    insightsTitle: "Phân tích website và SEO cho bạn biết gì",
    insights: [
      "Nguồn truy cập đáng đầu tư thêm và nguồn đông nhưng yếu, kèm số chuyển đổi có thể thêm.",
      "Trang mất khách (tỷ lệ thoát cao hơn mức chung) và trang tốt nhất.",
      "Từ khóa gần top (vị trí 7–20) và từ khóa đã lên top nhưng CTR thấp, kèm lượt nhấp có thể thêm mỗi tháng.",
      "GA4 và Search Console là hai nguồn đo khác nhau nên số không bao giờ khớp từng con số; Search Console còn chậm vài ngày.",
    ],
    faq: [
      { q: "Vì sao số lượt truy cập khác với Search Console?", a: "GA4 đếm phiên từ mọi nguồn, Search Console chỉ đếm lượt nhấp từ kết quả tìm kiếm Google. Hai nguồn đo khác nhau nên dùng song song, đừng ép chúng bằng nhau." },
      { q: "Tôi chưa có cột Trang hoặc Từ khóa?", a: "Vẫn dùng được: các nhận định về trang hoặc từ khóa sẽ được bỏ qua và Cerno ghi chú cần thêm cột nào." },
      { q: "Có tự lấy dữ liệu từ GA4 được không?", a: "Hiện bạn xuất báo cáo rồi tải lên. Kết nối tự động qua API sẽ làm sau." },
    ],
  },
};
