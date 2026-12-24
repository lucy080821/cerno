import { REVIEW_DAYS } from "@/lib/publish/review";
import type { Metadata } from "next";
import Link from "next/link";
import { Callout, LegalShell, Section } from "@/components/legal/Legal";
import t from "@/components/legal/legal.module.css";
import { AUTO_SYNC_MINUTES } from "@/lib/google/constants";
import { FEEDBACK_IMAGE_DAYS } from "@/lib/feedback/feedback";
import { site } from "@/lib/site";

export const metadata: Metadata = {
  title: `Chính sách quyền riêng tư | ${site.name}`,
  description: `Cách ${site.name} thu thập, sử dụng và bảo vệ dữ liệu của bạn, gồm cả dữ liệu lấy từ Google Sheets.`,
};

const POLICY_URL = "https://developers.google.com/terms/api-services-user-data-policy";
const hours = AUTO_SYNC_MINUTES / 60;

export default function PrivacyPage() {
  const name = site.name;
  const mail = site.legal.contactEmail;

  return (
    <LegalShell title="Chính sách quyền riêng tư">
      <Section id="gioi-thieu" title="1. Giới thiệu">
        <p>
          {name} là ứng dụng giúp bạn thiết kế dashboard từ dữ liệu của chính bạn (Google Sheets, hoặc file đơn hàng Excel/CSV bạn tải lên), xem trên web và
          điện thoại. Dịch vụ do <strong>{site.legal.operator}</strong> vận hành (“chúng tôi”). Chính sách này giải thích chúng
          tôi thu thập dữ liệu gì, dùng để làm gì, chia sẻ với ai và bạn có những quyền nào. Dùng {name} nghĩa là bạn đã
          đọc chính sách này và <Link href="/terms">Điều khoản sử dụng</Link>.
        </p>
      </Section>

      <Section id="du-lieu-thu-thap" title="2. Dữ liệu chúng tôi thu thập">
        <h3>2.1. Thông tin tài khoản</h3>
        <p>
          Khi bạn đăng nhập bằng Google, chúng tôi nhận <strong>tên, địa chỉ email, ảnh đại diện và mã định danh tài khoản
          Google</strong> của bạn. Chúng tôi không nhận mật khẩu Google của bạn.
        </p>
        <p>
          Khi bạn đăng nhập bằng mã gửi qua email, chúng tôi chỉ nhận <strong>địa chỉ email</strong> của bạn; mã một lần được gửi tới
          email đó và hết hiệu lực sau ít phút. Đăng nhập bằng Google và bằng email cùng một địa chỉ là cùng một tài khoản.
        </p>

        <h3>2.2. Dữ liệu từ Google Sheets (dữ liệu người dùng Google)</h3>
        <p>
          {name} chỉ xin quyền Google ở mức <code>drive.file</code>: truy cập <strong>duy nhất những file bạn chủ động chọn</strong>{" "}
          bằng hộp thoại Google Picker. Chúng tôi không xem được các file khác trong Google Drive của bạn, không truy cập
          Gmail, Lịch hay danh bạ.
        </p>
        <p>Với file bạn đã chọn, chúng tôi <strong>chỉ đọc</strong> (không tạo, sửa, xóa hay chia sẻ file):</p>
        <ul>
          <li>tên file và danh sách các tab;</li>
          <li>nội dung các ô của tab bạn chọn làm nguồn dữ liệu.</li>
        </ul>
        <p>
          Chúng tôi lưu một <strong>bản sao</strong> (giá trị các ô, tên cột và kiểu cột đã nhận diện) trong cơ sở dữ liệu của {name},
          để vẽ biểu đồ nhanh mà không gọi Google mỗi lần bạn xem. Bản sao được tự động làm mới mỗi {hours} giờ và khi bạn bấm
          “Cập nhật dữ liệu”.
        </p>
        <p>
          Để làm mới tự động khi bạn không trực tuyến, chúng tôi lưu <strong>mã làm mới (refresh token)</strong> của Google.
          Mã này được <strong>mã hóa</strong> (AES-256-GCM) trước khi lưu và chỉ máy chủ của chúng tôi đọc được.
        </p>

        <p>
          Khi bạn bấm “Nhập từ Google Drive” trong thư viện, video hoặc ảnh bạn chọn được <strong>trình duyệt của bạn</strong> tải thẳng
          từ Google rồi đưa vào thư viện như một file trên máy. Bản trong thư viện độc lập với file trong Drive: xóa bản này không ảnh hưởng bản kia.
        </p>

        <h3>2.3. Nội dung bạn tạo</h3>
        <ul>
          <li>Các dashboard của bạn (vị trí, loại biểu đồ, cột dữ liệu được dùng, bộ lọc, màu sắc, tên trang...).</li>
          <li>Email của những người bạn mời xem hoặc sửa dashboard, dùng để cấp quyền và gửi email mời. Email mời nêu tên và email của bạn, tên dashboard và vai trò được cấp.</li>
          <li>Email, tên và yêu cầu riêng của người nhận báo cáo định kỳ (do bạn hoặc chủ dashboard đăng ký), dùng để gửi báo cáo theo lịch. Mỗi email có link huỷ nhận. Chúng tôi lưu nhật ký gửi (thời điểm, trạng thái, không lưu nội dung báo cáo) và danh sách người đã huỷ nhận để không gửi lại.</li>
          <li>
            Ảnh bạn tải lên (vd logo). Ảnh được lưu ở kho ảnh <strong>công khai theo đường dẫn</strong>: ai có đúng đường dẫn
            đều xem được ảnh đó. Vì vậy đừng tải lên ảnh nhạy cảm.
          </li>
          <li>
            Góp ý bạn gửi qua nút “Góp ý”: loại góp ý, điểm đánh giá, nội dung, ảnh bạn tự đính kèm (tự xóa khỏi hệ thống sau {FEEDBACK_IMAGE_DAYS} ngày), trang đang mở (chỉ đường dẫn) và,
            nếu bạn cho phép liên hệ lại, tên và email đăng nhập. Góp ý được lưu để cải thiện sản phẩm và được gửi bằng email
            tới hộp thư hỗ trợ của chúng tôi; không dùng cho quảng cáo.
          </li>
        </ul>

        <h3>2.4. Dữ liệu kỹ thuật</h3>
        <ul>
          <li>Cookie phiên đăng nhập (xem mục 9).</li>
          <li>Nguồn truy cập khi bạn tạo tài khoản: tên trang web đã dẫn bạn tới hoặc nhãn chiến dịch (UTM) trên link. Thông tin này lưu trong hồ sơ tài khoản, bị xóa cùng tài khoản, và không dùng cho quảng cáo.</li>
          <li>Cài đặt của workspace ở trang Cài đặt: giờ đăng ưa thích, lựa chọn nhận email và hồ sơ thương hiệu bạn nhập (giới thiệu, giọng văn, từ nên dùng và cần tránh, liên hệ, hashtag, caption mẫu). Khi AI viết caption, hồ sơ thương hiệu được gửi cùng thông tin video tới nhà cung cấp AI đang dùng. Các cài đặt này bị xóa cùng workspace.</li>
          <li>Email báo về bài đăng, kết nối và dung lượng (sự cố, bài đã đăng, lịch trong ngày, nhắc lịch trống, tổng kết tuần): gửi tới email đăng nhập của chủ workspace, gồm tên bài, nền tảng, tên tài khoản, giờ đăng, link bài, lượt xem, lưu ý hoặc lý do lỗi và dung lượng đã dùng. Bạn bật, tắt từng loại ở trang Cài đặt. Chúng tôi lưu nhật ký loại email và việc đã báo để không gửi trùng, tự xóa sau 90 ngày.</li>
          <li>Thông báo trong ứng dụng (chuông ở thanh trên): chúng tôi lưu thời điểm bạn đọc từng thông báo và có bấm nút của nó hay không, để đánh dấu đã đọc và thống kê số người đọc. Dữ liệu này bị xóa cùng tài khoản.</li>
          <li>Khi có tài khoản mới, hệ thống gửi email nội bộ cho người quản trị {name}, gồm email, tên, thời điểm và cách đăng ký, nguồn truy cập, tên workspace và gói.</li>
          <li>
            Địa chỉ IP được dùng tạm thời trong bộ nhớ máy chủ để giới hạn tần suất gọi trợ lý AI (chống lạm dụng), không lưu
            lâu dài vào cơ sở dữ liệu. Nhà cung cấp hosting có thể ghi nhật ký truy cập theo cấu hình của họ.
          </li>
          <li>Thông báo lỗi kỹ thuật khi một thao tác thất bại (không chứa nội dung dữ liệu của bạn).</li>
        </ul>

        <h3>2.5. Dữ liệu chúng tôi không thu thập</h3>
        <p>
          Hiện {name} miễn phí nên chúng tôi <strong>không thu thông tin thanh toán</strong>, không dùng cookie quảng cáo và
          chưa dùng công cụ phân tích hành vi. Nếu sau này thay đổi, chúng tôi sẽ cập nhật chính sách này trước khi áp dụng.
        </p>

        <h3>2.6. File đơn hàng bạn tải lên (Excel/CSV)</h3>
        <p>
          Khi bạn tải lên file đơn hàng (ví dụ file xuất từ Shopee hoặc TikTok Shop), máy chủ của chúng tôi đọc file để nhận diện
          cột. <strong>File gốc không được lưu.</strong> Chỉ các cột cần cho biểu đồ được giữ lại trong cơ sở dữ liệu: kênh bán, mã đơn,
          ngày đặt, trạng thái, SKU, tên sản phẩm, phân loại, số lượng, thành tiền, phí sàn (nếu có), tỉnh/thành và phương thức
          thanh toán.
        </p>
        <p>
          Tên, số điện thoại và địa chỉ của người mua <strong>không được lưu và không được hiển thị</strong>, trừ khi chính bạn chọn một
          cột như vậy làm cột dữ liệu khác. Đây là dữ liệu của bạn, không phải dữ liệu từ Google: các cam kết ở mục 4 về dữ liệu
          Google không áp dụng riêng cho nó, nhưng mục 3, 5, 6 và 7 áp dụng như với mọi dữ liệu khác của bạn.
        </p>
        <p>
          Nếu bạn nối một tab Google Sheet làm nguồn đơn hàng, máy chủ của chúng tôi đọc tab đó (chỉ đọc, qua Google Sheets API) khi bạn nối,
          mỗi 2 giờ và khi bạn bấm Cập nhật. <strong>Nội dung gốc của tab không được lưu:</strong> cũng như với file tải lên, chỉ các cột đã
          được ánh xạ ở trên được giữ lại; tên, số điện thoại và địa chỉ người mua trong Sheet không được lưu. Vì đây là dữ liệu đọc từ
          Google, các cam kết ở mục 4 áp dụng cho nó. Ngắt kết nối Sheet ở trang Nguồn dữ liệu là dừng việc đọc; dữ liệu đã nhập được giữ
          cho đến khi bạn xóa nguồn hoặc xóa tài khoản.
        </p>
      
        <h3>2.7. File dữ liệu bất kỳ và kênh YouTube</h3>
        <p>
          Bạn có thể tải lên file Excel/CSV bất kỳ (ví dụ báo cáo quảng cáo hay số liệu mạng xã hội) làm nguồn dữ liệu. Máy chủ đọc file để
          nhận diện kiểu cột; <strong>file gốc không được lưu</strong>, chỉ các dòng và cột của bảng bạn chọn nhập được lưu trong cơ sở dữ liệu
          để vẽ biểu đồ. Hãy không đưa thông tin cá nhân của người khác vào file nếu không cần.
        </p>
        <p>
          Với các kênh YouTube đã kết nối trước đây bằng link, Cerno dùng <strong>YouTube API Services</strong> để đọc số liệu <strong>công khai</strong> của
          kênh đó (tiêu đề, ngày đăng, lượt xem, lượt thích, số bình luận, thời lượng của các video) và lưu bản sao, cập nhật mỗi ngày. Cerno không
          truy cập tài khoản YouTube của bạn. Bằng việc dùng tính năng này, bạn đồng ý bị ràng buộc bởi{" "}
          <a href="https://www.youtube.com/t/terms" target="_blank" rel="noreferrer">Điều khoản Dịch vụ của YouTube</a> và{" "}
          <a href="https://policies.google.com/privacy" target="_blank" rel="noreferrer">Chính sách quyền riêng tư của Google</a>. Bạn có thể xóa
          nguồn bất kỳ lúc nào ở trang Nguồn dữ liệu để xóa bản sao.
        </p>
        <p>
          Nếu bạn chọn kết nối YouTube Analytics, Cerno xin thêm hai quyền chỉ-đọc của Google: xem tài khoản YouTube của bạn và xem báo cáo YouTube Analytics. Cerno đọc số liệu riêng của kênh (thời gian xem, người đăng ký mới và mất, nguồn truy cập, số liệu từng video) rồi lưu bản sao thành nguồn dữ liệu, cập nhật mỗi ngày. Cerno không đăng, sửa hay xóa gì trên kênh của bạn. Quyền truy cập lâu dài (refresh token) được mã hóa trước khi lưu. Vì đây là dữ liệu đọc từ Google, các cam kết ở mục 4 áp dụng cho nó. Bạn ngắt kết nối bất kỳ lúc nào ở trang Nguồn dữ liệu (Cerno thu hồi quyền ở Google) hoặc ở trang Bảo mật tài khoản Google của bạn; dữ liệu đã lấy được giữ cho đến khi bạn xóa nguồn hoặc xóa tài khoản.
        </p>

        <h3>2.8. Đăng video và ảnh lên Facebook, YouTube, TikTok, Instagram và LinkedIn</h3>
        <p>
          Nếu bạn dùng tính năng Đăng bài, video bạn tải lên (và ảnh bìa tự tạo) được lưu trong kho lưu trữ riêng tư của Supabase, chỉ
          thành viên workspace của bạn mở được qua link tạm có hạn. Video, tiêu đề, caption, hashtag và lịch đăng được dùng để đăng lên
          đúng tài khoản bạn chọn, vào đúng giờ bạn hẹn hoặc khi bạn bấm Đăng ngay. Cerno không tự đăng gì khi bạn chưa yêu cầu.
        </p>
        <p>
          Ảnh trong thư viện ảnh được trình duyệt của bạn đổi sang JPEG (cạnh dài tối đa 1920 điểm ảnh) trước khi tải lên, nên thông tin
          kèm theo trong file gốc (như vị trí GPS, đời máy chụp) không được gửi lên Cerno. Việc sửa ảnh (cắt, xoay, chỉnh màu, bộ lọc, chèn
          chữ) chạy hoàn toàn trong trình duyệt; Cerno chỉ lưu ảnh kết quả. Khi đăng ảnh hoặc video lên TikTok, TikTok tự tải file qua đường link trên
          tên miền đã xác minh, nên Cerno tạo một link riêng trên tên miền của Cerno, có chữ ký và tự hết hạn sau 3 giờ, chỉ mở được đúng
          file đó để TikTok tải về.
        </p>
        <p>
          Khi bạn kết nối Fanpage, kênh YouTube, tài khoản TikTok, Instagram hoặc LinkedIn, Cerno nhận quyền đăng bài thay bạn: với Facebook là quyền quản lý
          và đăng nội dung của các Page bạn chọn; với YouTube là quyền tải video lên và xem kênh; với TikTok là quyền đăng video, ảnh và xem thông tin
          cơ bản của tài khoản (tên, ảnh đại diện); với Instagram (tài khoản chuyên nghiệp liên kết với Fanpage, cấp quyền qua đăng nhập Facebook) là quyền xem các Page bạn chọn để tìm tài khoản Instagram liên kết, đăng Reels, ảnh và đọc tên người dùng, mã tài khoản, lượt thích và bình luận của bài Cerno đã đăng (để đăng, Instagram tải video hoặc ảnh từ một link tạm có hạn); với LinkedIn là quyền đăng bài lên trang cá nhân của bạn và đọc tên, ảnh đại diện, mã
          tài khoản (LinkedIn chỉ cấp quyền 60 ngày, hết hạn thì bạn kết nối lại; Cerno không đọc bài, mạng lưới hay tin nhắn LinkedIn của bạn). Mã truy cập được mã hóa AES-256-GCM trước khi lưu. Với Facebook và YouTube, sau khi đăng,
          Cerno đọc lượt xem, lượt thích và bình luận của bài trong 30 ngày đầu để hiện ở trang Trạng thái; với TikTok, Cerno không đọc
          danh sách video hay số liệu của bài. Với TikTok, Cerno chỉ đăng khi bạn đã đồng ý trên màn hình soạn bài, và bạn tự chọn ai được
          xem video.
        </p>
        <p>
          Nếu bạn bấm “AI viết caption”, Cerno gửi tên video và phần mô tả bạn nhập (không gửi file video) tới nhà cung cấp AI bạn tự chọn
          bằng API key của chính bạn (Anthropic, OpenAI hoặc máy chủ AI bạn tự vận hành). API key được mã hóa trước khi lưu và không bao
          giờ hiện lại đầy đủ; bạn xóa key bất kỳ lúc nào ở mục AI và thương hiệu ở trang Cài đặt. Việc xử lý ở nhà cung cấp đó theo chính sách riêng của họ.
        </p>
        <p>
          Khi các tính năng AI chạy bằng Claude, dù là key riêng của bạn hay khóa của Cerno, Cerno lưu số lượt gọi, số token và chi phí ước tính theo từng ngày và từng tài khoản (kèm tên model nếu là key riêng) để theo dõi mức sử dụng. Các số đếm này không chứa nội dung bạn gửi hay câu trả lời của AI, và bị xóa khi bạn xóa tài khoản.
        </p>
        <p>
          Với gói Trả phí, nếu bạn chưa gắn key riêng, các tính năng AI trên (viết caption, xem hình, chọn đoạn để tách Short) chạy bằng khóa Anthropic của Cerno: tên video, mô tả, lời thoại nhận dạng được và các khung hình được gửi tới Anthropic và tính vào hạn mức lượt AI của gói; Cerno không lưu khung hình. Gói Miễn phí được dùng khóa này để tách thử vài video thành Short. Khi tách Short, lời thoại kèm mốc thời gian của video được gửi để AI chọn đoạn; việc cắt và dựng clip chạy hoàn toàn trên trình duyệt của bạn.
        </p>
        <p>
          Nếu bạn dùng “Tạo phụ đề”, việc in chữ vào video chạy ngay trong trình duyệt của bạn (bằng ffmpeg.wasm): trình duyệt tải về đoạn mã xử lý
          video từ mạng phân phối công cộng jsDelivr (chỉ tải mã, không gửi video hay dữ liệu của bạn đi). Cerno chỉ lưu dòng phụ đề bạn chỉnh và,
          nếu bạn chọn in, một bản video có phụ đề trong kho lưu trữ của bạn; xóa video sẽ xóa cả bản này.
        </p>
        <p>
          Nếu bạn dùng “AI xem và nghe video” (bấm tay hoặc bật tự phân tích khi tải lên), trình duyệt của bạn tách phần âm thanh của video và
          cắt vài khung hình nhỏ (không gửi file video). Âm thanh đi qua máy chủ Cerno tới dịch vụ nhận dạng giọng nói: ElevenLabs bằng key
          dùng chung do Cerno cung cấp, hoặc dịch vụ bạn tự chọn bằng API key của chính bạn (ElevenLabs hoặc OpenAI); các khung hình đi qua máy chủ Cerno tới nhà cung cấp AI bạn đã chọn (Claude, OpenAI hoặc máy
          chủ AI bạn tự gắn) để AI mô tả hình ảnh. Cerno không lưu âm thanh và không lưu khung hình; chỉ lưu lời thoại nhận dạng được, đoạn chữ
          mô tả hình ảnh và bản nháp caption AI soạn sẵn cho video đó, và bạn xóa chúng bằng cách xóa video. Lời thoại và đoạn mô tả hình ảnh
          cũng được gửi cho nhà cung cấp AI viết caption bạn đã chọn ở đoạn trên. Với ảnh, “AI xem ảnh” gửi một bản thu nhỏ của ảnh (cạnh
          dài tối đa 640 điểm ảnh) theo cùng đường đó; Cerno không lưu bản thu nhỏ này.
        </p>
        <p>
          Với video dài hơn 10 phút ở gói Trả phí, trình duyệt gửi âm thanh thành từng khúc tối đa 10 phút theo cùng đường đó; Cerno không lưu các khúc này.
          “Sửa bằng lời thoại” và “Làm sạch âm thanh” chạy hoàn toàn trong trình duyệt của bạn.
        </p>
        <p>
          Khi bạn bấm “AI chia mục lục video”, Cerno gửi tên video và lời thoại; khi bấm “Dịch phụ đề”, Cerno gửi các dòng phụ đề; khi bấm “Gợi ý ý tưởng”
          hoặc “Viết kịch bản”, Cerno gửi chủ đề bạn nhập, hồ sơ thương hiệu, tên, vài câu mở đầu lời thoại và lượt xem của các video trong thư viện. Dữ liệu này đi tới nhà
          cung cấp AI bạn đã gắn key, hoặc Anthropic bằng khóa của Cerno. Cerno không lưu ý tưởng và kịch bản trên máy chủ, chúng chỉ nằm trong trình duyệt của bạn.
        </p>
        <p>
          Khi bạn bật “Chia sẻ xem trước”, Cerno tạo một link riêng cho bài đó. <strong>Ai có link đều xem được</strong> tên workspace, video hoặc ảnh,
          chú thích, tên tài khoản và giờ đăng của bài, và duyệt hoặc yêu cầu sửa mà không cần tài khoản. Link hết hạn sau {REVIEW_DAYS} ngày, và ngừng
          hoạt động ngay khi bạn tắt chia sẻ hoặc sửa bài. Cerno lưu quyết định và góp ý của người duyệt, không hỏi tên hay email của họ.
        </p>
        <p>
          Bạn ngắt kết nối tài khoản ở thẻ Tài khoản của trang Đăng bài, hoặc thu hồi quyền ở Facebook, Google, TikTok, Instagram, LinkedIn. Xóa video trong thư
          viện là xóa file khỏi kho lưu trữ của Cerno; bài đã đăng trên các nền tảng không bị gỡ, bạn tự gỡ trên nền tảng đó nếu muốn.
        </p>
      </Section>

      <Section id="muc-dich" title="3. Chúng tôi dùng dữ liệu để làm gì">
        <ul>
          <li>Đăng nhập, nhận diện bạn và giữ dashboard của bạn riêng tư.</li>
          <li>Đọc dữ liệu từ các file Google Sheets bạn đã chọn và vẽ thành biểu đồ, bảng, KPI.</li>
          <li>Đọc file đơn hàng bạn tải lên, gộp các kênh bán và vẽ thành biểu đồ, bảng, KPI.</li>
          <li>Chạy các tính năng bạn bật: tự cập nhật dữ liệu, trợ lý AI, chia sẻ và thông báo (khi có).</li>
          <li>Bảo vệ dịch vụ: chống lạm dụng, điều tra lỗi bảo mật, tuân thủ pháp luật.</li>
          <li>Trả lời khi bạn liên hệ hỗ trợ.</li>
        </ul>
        <p>
          Chúng tôi <strong>không bán</strong> dữ liệu của bạn, không dùng để quảng cáo, và <strong>không dùng dữ liệu của bạn
          (kể cả dữ liệu từ Google) để huấn luyện mô hình AI</strong>.
        </p>
      </Section>

      <Section id="google-limited-use" title="4. Dữ liệu từ Google và yêu cầu “Limited Use”">
        <Callout>
          <p>
            {name}’s use and transfer to any other app of information received from Google APIs will adhere to the{" "}
            <a href={POLICY_URL} target="_blank" rel="noreferrer">Google API Services User Data Policy</a>, including the
            Limited Use requirements.
          </p>
          <p data-vi-only>
            Việc {name} sử dụng và chuyển giao thông tin nhận được từ các API của Google sang bất kỳ ứng dụng nào khác sẽ tuân
            thủ Chính sách dữ liệu người dùng của Google API Services, bao gồm cả các yêu cầu về Sử dụng hạn chế (Limited Use).
          </p>
        </Callout>
        <p>Cụ thể:</p>
        <ul>
          <li>Chúng tôi chỉ dùng dữ liệu Google để cung cấp và cải thiện các tính năng bạn thấy trên màn hình (dashboard từ Sheets của bạn).</li>
          <li>Chúng tôi không chuyển dữ liệu Google cho bên khác, trừ khi cần để cung cấp tính năng bạn yêu cầu (mục 5, 6), để tuân thủ pháp luật, hoặc khi bạn đồng ý.</li>
          <li>Con người của chúng tôi không đọc dữ liệu Google của bạn, trừ khi bạn cho phép (vd để hỗ trợ), vì mục đích bảo mật, hoặc theo yêu cầu pháp luật.</li>
          <li>Chúng tôi không dùng dữ liệu Google để quảng cáo và không dùng để phát triển hay huấn luyện mô hình AI/học máy tổng quát.</li>
        </ul>
      </Section>

      <Section id="tro-ly-ai" title="5. Trợ lý AI">
        <p>
          Khi bạn nhắn tin cho trợ lý AI, ứng dụng gửi tới nhà cung cấp AI (mục 6) <strong>một bản tóm tắt dashboard</strong> để
          trả lời đúng ngữ cảnh, gồm: câu hỏi của bạn; cấu trúc dashboard (tên biểu đồ, tên cột); số liệu đã được gộp (tổng,
          trung bình, nhỏ nhất, lớn nhất, kết quả của từng biểu đồ); bộ lọc đang bật; và <strong>tối đa 3 dòng dữ liệu mẫu</strong>{" "}
          của mỗi nguồn (giá trị thật của các ô trong những dòng đó). Chúng tôi <strong>không</strong> gửi toàn bộ bảng dữ liệu.
        </p>
        <p>
          Nếu bạn không muốn gửi những thông tin này, đừng dùng khung chat AI: không nhắn thì không có gì được gửi đi. Với khung chat AI trong trình chỉnh sửa dashboard, chúng tôi không lưu nội dung hội thoại trên máy chủ của mình (lịch sử chỉ nằm trong trình duyệt của bạn cho tới khi bạn đóng hoặc xóa).
        </p>
        <p>
          Trang “Hỏi AI”: khi bạn chọn nguồn dữ liệu và đặt câu hỏi, AI tự tra cứu số liệu từ các nguồn bạn chọn. Nhà cung cấp AI nhận câu hỏi của bạn, tên và cấu trúc cột của các nguồn đã chọn, và kết quả các truy vấn gộp số liệu mà AI yêu cầu (ví dụ doanh thu theo kênh, lãi theo sản phẩm, gồm tên sản phẩm và tên kênh), cùng tối đa 10 dòng dữ liệu mẫu khi AI cần xem dữ liệu thô. Chúng tôi không gửi toàn bộ bảng dữ liệu. Nguồn đơn hàng đã chuẩn hóa không chứa thông tin người mua (không được lưu); với Google Sheets, dòng mẫu là giá trị thật của các ô trong sheet bạn chọn. Khác với khung chat trong trình chỉnh sửa, trang Hỏi AI lưu lịch sử các cuộc trò chuyện (câu hỏi, câu trả lời và tên các nguồn đã chọn) trong cơ sở dữ liệu của chúng tôi, chỉ bạn xem được; bạn xóa từng cuộc trò chuyện ngay trên trang, và lịch sử bị xóa cùng tài khoản.
        </p>
        <p>
          Báo cáo định kỳ qua email: khi bạn bật, máy chủ tính số liệu của dashboard rồi gửi tới nhà cung cấp AI một bản tóm tắt gồm tên chỉ số, tên nhóm (ví dụ tên tỉnh, tên sản phẩm), số liệu đã gộp của kỳ báo cáo và kỳ trước, cùng yêu cầu riêng của người nhận (nếu có) để AI viết phần phân tích. Chúng tôi không gửi toàn bộ bảng dữ liệu hay dòng dữ liệu thô, và ảnh biểu đồ trong email do chúng tôi tự tạo, không gửi cho AI. Email báo cáo gửi qua Gmail tới địa chỉ người nhận. Ảnh biểu đồ trong email được lưu tạm ở kho ảnh công khai theo đường dẫn ngẫu nhiên và tự xóa sau 30 ngày; ai có đường dẫn đó (nằm trong email) đều xem được ảnh.
        </p>
        <p>
          Gửi qua Telegram: khi bạn bấm “Kết nối Telegram” và nhắn Start cho bot của Cerno, chúng tôi lưu mã cuộc trò chuyện Telegram của bạn, tên hiển thị và email tài khoản để biết gửi tin tới đâu. Chỉ bạn mới nối được Telegram của chính mình (mã nối ký số, hết hạn sau 15 phút). Khi bạn bật Telegram cho một báo cáo hoặc cảnh báo, nội dung tin (số liệu đã gộp, tên chỉ số, link) được gửi tới Telegram dưới dạng chữ. Bạn ngắt kết nối trong Cerno hoặc gõ /stop với bot để xóa liên kết này; xóa tài khoản cũng xóa liên kết.
        </p>
        <p>
          Nhập câu hỏi bằng giọng nói: ở các khung chat AI, khi bạn bấm nút micro, nhận dạng giọng nói do chính trình duyệt thực hiện (Web Speech API). Chrome và Edge gửi âm thanh bạn nói tới dịch vụ nhận dạng giọng nói của Google hoặc Microsoft để chuyển thành chữ, Safari xử lý theo cài đặt của Apple. Cerno không nhận, không ghi và không lưu âm thanh này; chúng tôi chỉ nhận chữ đã nhận dạng khi bạn bấm gửi câu hỏi. Micro chỉ bật khi bạn bấm nút và tắt khi bạn bấm lại, khi gửi câu hỏi hoặc khi rời trang.
        </p>
      </Section>

      <Section id="chia-se" title="6. Chia sẻ dữ liệu và bên xử lý">
        <p>Chúng tôi dùng các nhà cung cấp sau để vận hành dịch vụ. Họ chỉ xử lý dữ liệu theo mục đích dưới đây:</p>
        <div className={t.tableWrap}>
          <table className={t.table}>
            <thead>
              <tr><th>Bên</th><th>Vai trò</th><th>Dữ liệu liên quan</th></tr>
            </thead>
            <tbody>
              <tr><td>Google</td><td>Đăng nhập (OAuth), hộp chọn file (Picker), đọc Google Sheets (Sheets API)</td><td>Thông tin tài khoản; file và nội dung ô bạn chọn</td></tr>
              <tr><td>Supabase</td><td>Xác thực, cơ sở dữ liệu, kho lưu trữ ảnh</td><td>Tài khoản, dashboard, bản sao dữ liệu Sheets, token mã hóa, ảnh</td></tr>
              <tr><td>Groq</td><td>Trợ lý AI (khi bạn dùng)</td><td>Bản tóm tắt dashboard ở mục 5. Groq xử lý theo thỏa thuận dịch vụ và chính sách riêng của họ: <a href="https://groq.com/privacy-policy" target="_blank" rel="noreferrer">groq.com/privacy-policy</a></td></tr>
              <tr><td>Anthropic</td><td>Trợ lý AI và AI viết báo cáo khi dịch vụ AI miễn phí hết hạn mức (dự phòng, trả phí); AI viết caption, xem hình và chọn đoạn tách Short cho gói Trả phí chưa gắn key riêng, và lượt tách Short thử của gói Miễn phí</td><td>Bản tóm tắt như mục 5. Anthropic xử lý theo chính sách riêng của họ: <a href="https://www.anthropic.com/legal/privacy" target="_blank" rel="noreferrer">anthropic.com/legal/privacy</a></td></tr>
              <tr><td>Telegram</td><td>Gửi báo cáo và cảnh báo vào Telegram, chỉ khi bạn tự kết nối Telegram và bật kênh này</td><td>Mã cuộc trò chuyện Telegram và tên hiển thị bạn dùng trên Telegram; nội dung báo cáo hoặc cảnh báo (số liệu, tên chỉ số, link). Telegram xử lý theo chính sách riêng của họ: <a href="https://telegram.org/privacy" target="_blank" rel="noreferrer">telegram.org/privacy</a></td></tr>
              <tr><td>Google (Gmail)</td><td>Gửi email mời chia sẻ dashboard, mã đăng nhập một lần, báo cáo định kỳ và email báo về bài đăng cho người nhận</td><td>Email người nhận; tên và email của người mời, tên dashboard, vai trò, link mở dashboard; nội dung báo cáo (số liệu, phân tích, ảnh biểu đồ); tên bài đăng, tên tài khoản, link, lượt xem và lý do lỗi</td></tr>
              <tr><td>Google (YouTube API Services)</td><td>Đọc số liệu của kênh YouTube khi bạn kết nối YouTube Analytics, và số liệu công khai của các kênh đã kết nối bằng link trước đây</td><td>Mã kênh và quyền chỉ-đọc bạn cấp; chỉ nhận về số liệu của kênh và video</td></tr>
              <tr><td>Google hoặc Microsoft (nhận dạng giọng nói của trình duyệt)</td><td>Chuyển giọng nói thành chữ khi bạn bấm nút micro ở khung chat AI, tùy trình duyệt bạn dùng</td><td>Âm thanh bạn nói trong lúc micro bật. Dữ liệu đi thẳng từ trình duyệt của bạn tới dịch vụ đó, không qua máy chủ Cerno; xử lý theo chính sách riêng của nhà cung cấp trình duyệt</td></tr>
              <tr><td>ElevenLabs (hoặc OpenAI)</td><td>Nhận dạng giọng nói để AI đọc nội dung video, chỉ khi bạn dùng tính năng (bằng key dùng chung của Cerno hoặc key của bạn)</td><td>Phần âm thanh của video bạn chọn phân tích (không phải file video). Xử lý theo chính sách riêng của nhà cung cấp</td></tr>
              <tr><td>Meta (Facebook, Instagram)</td><td>Đăng Reels, video và bài ảnh lên Fanpage hoặc tài khoản Instagram bạn kết nối, đọc số liệu của bài đã đăng</td><td>Video hoặc ảnh, caption, hashtag, mã Page hoặc mã tài khoản Instagram và quyền bạn cấp. Meta xử lý theo chính sách riêng của họ: <a href="https://www.facebook.com/privacy/policy" target="_blank" rel="noreferrer">facebook.com/privacy/policy</a></td></tr>
              <tr><td>TikTok</td><td>Đăng video và ảnh lên tài khoản TikTok bạn kết nối</td><td>Video hoặc ảnh, caption, lựa chọn quyền xem và tương tác, mã tài khoản. TikTok xử lý theo chính sách riêng của họ: <a href="https://www.tiktok.com/legal/privacy-policy" target="_blank" rel="noreferrer">tiktok.com/legal/privacy-policy</a></td></tr>
              <tr><td>LinkedIn</td><td>Đăng video và ảnh lên trang LinkedIn cá nhân bạn kết nối</td><td>Video hoặc ảnh, caption, hashtag, chế độ hiển thị, mã tài khoản, tên và ảnh đại diện. LinkedIn xử lý theo chính sách riêng của họ: <a href="https://www.linkedin.com/legal/privacy-policy" target="_blank" rel="noreferrer">linkedin.com/legal/privacy-policy</a></td></tr>
              <tr><td>Google (YouTube API Services, đăng video)</td><td>Tải video lên kênh YouTube bạn kết nối, đọc số liệu của video đã đăng</td><td>Video, tiêu đề, mô tả, thẻ, mã kênh. Theo <a href="https://www.youtube.com/t/terms" target="_blank" rel="noreferrer">Điều khoản Dịch vụ của YouTube</a> và <a href="https://policies.google.com/privacy" target="_blank" rel="noreferrer">Chính sách quyền riêng tư của Google</a></td></tr>
              <tr><td>Nhà cung cấp AI do bạn chọn</td><td>Viết caption khi bạn bấm “AI viết caption”, bằng API key của chính bạn</td><td>Tên video và phần mô tả bạn nhập</td></tr>
              <tr><td>PayOS</td><td>Thanh toán gói Trả phí khi bạn bấm “Nâng cấp”</td><td>Số tiền, mã đơn và mã giao dịch. Số thẻ hoặc tài khoản ngân hàng bạn nhập ở trang của PayOS không đi qua Cerno và Cerno không lưu</td></tr>
              <tr><td>Nhà cung cấp hosting</td><td>Chạy ứng dụng web</td><td>Dữ liệu đi qua máy chủ khi bạn dùng dịch vụ; nhật ký truy cập</td></tr>
            </tbody>
          </table>
        </div>
        <p>
          Ngoài các bên trên, chúng tôi không chia sẻ dữ liệu của bạn cho ai, trừ khi pháp luật yêu cầu hoặc bạn tự bật tính năng
          chia sẻ (ví dụ mời người khác cùng xem dashboard, khi tính năng này có).
        </p>
      </Section>

      <Section id="luu-giu" title="7. Thời gian lưu giữ và xóa dữ liệu">
        <ul>
          <li>Dashboard: lưu cho tới khi bạn xóa. Xóa dashboard trong ứng dụng là xóa khỏi cơ sở dữ liệu của chúng tôi.</li>
          <li>Bản sao dữ liệu Google Sheets: lưu cho tới khi bạn xóa nguồn dữ liệu (nút “Xóa nguồn” ở trang quản lý) hoặc xóa tài khoản.</li>
          <li>Dữ liệu đơn hàng từ file bạn tải lên: lưu cho tới khi bạn xóa nguồn “Đơn hàng đa kênh” (nút “Xóa nguồn” ở trang quản lý) hoặc xóa tài khoản. File gốc không được lưu.</li>
          <li>Mã làm mới Google: lưu cho tới khi bạn xóa tài khoản hoặc thu hồi quyền ở Google (khi đó chúng tôi không đọc thêm được dữ liệu mới).</li>
          <li>Ảnh bạn tải lên: lưu cho tới khi bạn xóa tài khoản hoặc yêu cầu xóa.</li>
          <li>Lịch sử trang Hỏi AI (câu hỏi, câu trả lời): lưu cho tới khi bạn xóa cuộc trò chuyện hoặc xóa tài khoản.</li>
          <li>Video, ảnh và bài đăng của tính năng Đăng bài, mã truy cập Facebook/YouTube/TikTok/Instagram/LinkedIn và API key AI: lưu cho tới khi bạn xóa video, ngắt kết nối, xóa key hoặc xóa tài khoản.</li>
          <li>Góp ý: phần chữ được giữ để cải thiện sản phẩm. Khi bạn xóa tài khoản, tên, email và ảnh đính kèm bị xóa khỏi các góp ý đó.</li>
          <li>
            <strong>Tự xóa tài khoản:</strong> vào trang Cài đặt, mục “Hồ sơ và tài khoản”, gõ lại email để xác nhận. Chúng tôi xóa ngay khỏi hệ
            thống đang chạy: toàn bộ dashboard, nguồn dữ liệu và bản sao, ảnh và video đã tải lên, mã làm mới Google (đồng thời thu hồi quyền ở phía
            Google) và tài khoản đăng nhập. Thao tác không thể khôi phục. File Google Sheets gốc của bạn không bị ảnh hưởng.
          </li>
          <li>
            Nếu cần hỗ trợ xóa, gửi email tới <a href={`mailto:${mail}`}>{mail}</a>, chúng tôi xử lý trong vòng 30 ngày.
            Dữ liệu có thể còn tồn tại trong bản sao lưu của nhà cung cấp hạ tầng cho tới khi bị ghi đè theo chu kỳ của họ.
          </li>
        </ul>
      </Section>

      <Section id="bao-mat" title="8. Bảo mật">
        <ul>
          <li>Truyền tải qua HTTPS.</li>
          <li>Mỗi workspace được cô lập ở tầng cơ sở dữ liệu (Row Level Security): người dùng chỉ đọc và sửa được dữ liệu thuộc workspace của mình.</li>
          <li>Mã làm mới Google được mã hóa AES-256-GCM; khóa mã hóa và khóa dịch vụ chỉ nằm trên máy chủ, không bao giờ gửi xuống trình duyệt.</li>
          <li>Các lệnh do trợ lý AI đề xuất được kiểm tra trước khi áp dụng và có thể hoàn tác.</li>
        </ul>
        <p>Không hệ thống nào an toàn tuyệt đối. Nếu phát hiện sự cố bảo mật ảnh hưởng đến bạn, chúng tôi sẽ thông báo theo quy định pháp luật.</p>
      </Section>

      <Section id="cookie" title="9. Cookie và lưu trữ trên trình duyệt">
        <p>
          Chúng tôi chỉ dùng cookie <strong>cần thiết</strong>: cookie phiên đăng nhập của Supabase, để bạn không phải đăng nhập lại, và
          cookie ngôn ngữ giao diện (cerno.lang) để nhớ bạn chọn tiếng Việt hay tiếng Anh. Khi đã đăng nhập, lựa chọn ngôn ngữ
          cũng được lưu trong hồ sơ tài khoản để dùng lại ở thiết bị khác. Ngoài ra có cookie cerno_src ghi nguồn truy cập đầu tiên (mục 2.4), tự mất khi bạn đóng trình duyệt. Không có cookie quảng cáo hay theo dõi bạn trên trang khác. Trình duyệt có thể còn lưu bản nháp dashboard cũ (localStorage) từ thời bản
          thử nghiệm; bạn có thể chuyển nó lên tài khoản hoặc xóa dữ liệu trang trong trình duyệt.
        </p>
      </Section>

      <Section id="quyen" title="10. Quyền của bạn">
        <ul>
          <li><strong>Truy cập, chỉnh sửa:</strong> xem và sửa dashboard của bạn ngay trong ứng dụng; xuất dashboard ra file JSON.</li>
          <li><strong>Xóa:</strong> tự xóa dashboard, nguồn dữ liệu và tài khoản ngay trong ứng dụng (mục 7); hoặc yêu cầu qua email.</li>
          <li>
            <strong>Thu hồi quyền Google:</strong> vào{" "}
            <a href="https://myaccount.google.com/permissions" target="_blank" rel="noreferrer">myaccount.google.com/permissions</a>,
            chọn {name} và bỏ quyền truy cập bất cứ lúc nào.
          </li>
          <li><strong>Rút lại sự đồng ý, phản đối hoặc hỏi về dữ liệu của bạn:</strong> liên hệ <a href={`mailto:${mail}`}>{mail}</a>.</li>
        </ul>
      </Section>

      <Section id="tre-em" title="11. Trẻ em">
        <p>{name} không dành cho người dưới 16 tuổi và chúng tôi không cố ý thu thập dữ liệu của họ. Nếu bạn cho rằng một trẻ em đã đăng ký, hãy liên hệ để chúng tôi xóa.</p>
      </Section>

      <Section id="quoc-te" title="12. Xử lý dữ liệu ngoài Việt Nam">
        <p>
          Các nhà cung cấp ở mục 6 có thể xử lý và lưu trữ dữ liệu trên máy chủ đặt ngoài Việt Nam. Bằng việc dùng dịch vụ, bạn
          hiểu và đồng ý với việc này, và chúng tôi chỉ chọn nhà cung cấp có cam kết bảo mật phù hợp.
        </p>
      </Section>

      <Section id="thay-doi" title="13. Thay đổi chính sách">
        <p>
          Khi có thay đổi quan trọng (ví dụ thu thêm loại dữ liệu mới hoặc dùng dữ liệu cho mục đích mới), chúng tôi sẽ cập nhật
          trang này và ngày “Cập nhật lần cuối”, đồng thời thông báo trong ứng dụng hoặc qua email trước khi áp dụng.
        </p>
      </Section>

      <Section id="lien-he" title="14. Liên hệ">
        <p>
          Mọi câu hỏi hoặc yêu cầu về quyền riêng tư: <a href={`mailto:${mail}`}>{mail}</a>. Đơn vị vận hành: {site.legal.operator}.
          {site.legal.phone && (
            <> Điện thoại: <a href={`tel:${site.legal.phone.replace(/[^+\d]/g, "")}`}>{site.legal.phone}</a>.</>
          )}
        </p>
      </Section>
    </LegalShell>
  );
}
