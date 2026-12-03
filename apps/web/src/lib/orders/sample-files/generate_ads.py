"""Tạo file THEO DÕI QUẢNG CÁO mô phỏng, khớp với hai file bán hàng mô phỏng cùng thư mục.

Hai chế độ (cần openpyxl; sau đó chạy recalc của skill xlsx/LibreOffice để có giá trị tính sẵn):

  python3 -I generate_ads.py                          # 01-15/11/2026, đọc hai file bán hàng ngắn cùng thư mục
  python3 -I generate_long.py <thư mục>               # sinh 2 file đơn hàng dài (26/11/2024 - 25/11/2026)
  python3 -I generate_ads.py --long <thư mục> [ra]    # file theo dõi quảng cáo 2 năm, dựa trên 2 file dài đó

Doanh số theo ngày/kênh được TÍNH LẠI từ các file bán hàng mô phỏng; số liệu quảng cáo (chi phí, hiển thị, nhấp,
đơn/doanh thu từ quảng cáo) là số BỊA tất định (hạt giống cố định), đảm bảo không vượt doanh số thật của ngày đó.
"""
import collections
import datetime as dt
import random
import sys
from pathlib import Path

import openpyxl
from openpyxl.chart import BarChart, LineChart, Reference
from openpyxl.styles import Alignment, Border, Font, PatternFill, Side
from openpyxl.utils import get_column_letter
from openpyxl.worksheet.datavalidation import DataValidation

HERE = Path(__file__).resolve().parent
SHOPEE = HERE / "MO-PHONG_Shopee_Order.all.20261101_20261115.xlsx"
TIKTOK = HERE / "MO-PHONG_TikTokShop_OrderSKUList_2026-11.xlsx"
OUT = HERE / "MO-PHONG_Theo-doi-quang-cao_2026-11.xlsx"
LONG_START, LONG_END = dt.date(2024, 11, 26), dt.date(2026, 11, 25)

DAYS = [dt.date(2026, 11, d) for d in range(1, 16)]


def _agg(rows, day_of, status_of, rev_col):
    """Gom theo ngày: [đơn đặt, đơn hủy, đơn hoàn, doanh thu đơn hợp lệ]. Trạng thái lấy theo dòng đầu của đơn."""
    seen = {}
    day_stat = collections.defaultdict(lambda: [0, 0, 0, 0])
    for x in rows:
        oid = x[0]
        if oid not in seen:
            kind = status_of(x)  # "ok" | "cancel" | "return"
            seen[oid] = kind
            st = day_stat[day_of(x)]
            st[0] += 1
            if kind == "cancel":
                st[1] += 1
            elif kind == "return":
                st[2] += 1
        if seen[oid] == "ok":
            day_stat[day_of(x)][3] += x[rev_col]
    return day_stat


def sales_from_files(long_dir=None):
    """({kênh: {ngày: (đơn đặt, đơn hủy, đơn hoàn, doanh thu đơn hợp lệ)}}, danh sách ngày)"""
    if long_dir:
        ld = Path(long_dir)
        sp = next(ld.glob("MO-PHONG_Shopee_Order.all.*.xlsx"))
        tp = next(ld.glob("MO-PHONG_TikTokShop_OrderSKUList_*.xlsx"))
        days = [LONG_START + dt.timedelta(days=i) for i in range((LONG_END - LONG_START).days + 1)]
    else:
        sp, tp, days = SHOPEE, TIKTOK, DAYS
    out = {}
    ws = openpyxl.load_workbook(sp, read_only=True, data_only=True).active
    it = ws.iter_rows(values_only=True)
    ix = {k: i for i, k in enumerate(next(it))}
    ST, DAY, REV = ix["Trạng Thái Đơn Hàng"], ix["Ngày đặt hàng"], ix["Tổng giá bán (sản phẩm)"]
    kind = lambda x: "cancel" if x[ST] == "Đã hủy" else ("return" if x[ST] == "Trả hàng/Hoàn tiền" else "ok")
    st = _agg(it, lambda x: dt.date.fromisoformat(x[DAY][:10]), kind, REV)
    out["Shopee"] = {d: tuple(st[d]) for d in days}
    ws = openpyxl.load_workbook(tp, read_only=True, data_only=True).active
    it = ws.iter_rows(values_only=True)
    ix = {k: i for i, k in enumerate(next(it))}
    next(it)  # hàng mô tả cột
    ST, DAY, REV = ix["Order Status"], ix["Created Time"], ix["SKU Subtotal After Discount"]
    kind = lambda x: "cancel" if x[ST] == "Canceled" else ("return" if x[ST] == "Returned" else "ok")
    day_of = lambda x: dt.date(int(x[DAY][6:10]), int(x[DAY][3:5]), int(x[DAY][0:2]))
    st = _agg(it, day_of, kind, REV)
    out["TikTok Shop"] = {d: tuple(st[d]) for d in days}
    return out, days


# Chiến dịch bản NGẮN: (kênh, tên, chi/ngày thấp, cao, CPM đồng/1000 hiển thị, CTR thấp, cao, tỷ lệ đơn quy cho QC)
CAMPAIGNS = [
    ("Shopee", "Shopee Ads - Tìm kiếm sản phẩm", 45000, 85000, 32000, 0.016, 0.026, 0.65),
    ("Shopee", "Shopee Ads - Khám phá (gợi ý)", 25000, 50000, 24000, 0.008, 0.015, 0.25),
    ("TikTok Shop", "TikTok Ads - GMV Max", 60000, 110000, 38000, 0.012, 0.020, 0.55),
    ("TikTok Shop", "TikTok Ads - Video Shop (Spark Ads)", 50000, 95000, 30000, 0.006, 0.011, 0.22),
]
# Chiến dịch bản DÀI: chi phí theo % doanh thu hợp lệ của kênh trong ngày, đơn quy cho QC theo % đơn hợp lệ.
# (kênh, tên, bắt đầu, kết thúc, % chi/doanh thu, % đơn quy cho QC, CPM, CTR thấp, CTR cao, xác suất nghỉ chạy mỗi ngày, hao mòn hiệu quả sau 2 năm)
LONG_CAMPAIGNS = [
    ("Shopee", "Shopee Ads - Tìm kiếm sản phẩm", dt.date(2024, 11, 26), None, 0.065, 0.45, 32000, 0.016, 0.026, 0.02, 0.0),
    ("Shopee", "Shopee Ads - Khám phá (gợi ý)", dt.date(2025, 3, 1), None, 0.035, 0.12, 24000, 0.008, 0.015, 0.08, 0.0),
    ("TikTok Shop", "TikTok Ads - GMV Max", dt.date(2024, 11, 26), None, 0.095, 0.42, 38000, 0.012, 0.020, 0.02, 0.18),
    ("TikTok Shop", "TikTok Ads - Video Shop (Spark Ads)", dt.date(2025, 6, 1), None, 0.060, 0.08, 30000, 0.006, 0.011, 0.10, 0.0),
]


def sale_boost(d):
    """Ngày sale/lương: chi quảng cáo tăng thêm so với tỷ lệ thường ngày (cùng ngày đó doanh thu cũng tăng mạnh)."""
    if (d.month, d.day) in ((11, 11), (12, 12), (9, 9)):
        return 1.8
    if d.month == d.day or (d.month == 11 and d.weekday() == 4 and d.day >= 23):
        return 1.4
    if d.day == 25:
        return 1.1
    return 1.0


def build_ads(sales, days, long_mode=False):
    rnd = random.Random(20261101 if not long_mode else 20241126)
    rows = []
    pool = {}
    span = max(1, (days[-1] - days[0]).days)
    if not long_mode:
        for d in days:
            for ch, name, lo, hi, cpm, c_lo, c_hi, share in CAMPAIGNS:
                spend = round(rnd.uniform(lo, hi), -3)
                imp = int(spend / cpm * 1000 * rnd.uniform(0.9, 1.1))
                clk = int(imp * rnd.uniform(c_lo, c_hi))
                placed, canceled, returned, rev = sales[ch][d]
                valid = placed - canceled - returned
                left_o, left_r = pool.get((d, ch), (valid, rev))
                orders = min(left_o, round(valid * share * rnd.uniform(0.7, 1.2)))
                revenue = 0
                if orders > 0 and valid > 0:
                    revenue = min(left_r, int(round(rev * orders / valid * rnd.uniform(0.85, 1.1), -3)))
                pool[(d, ch)] = (left_o - orders, left_r - revenue)
                rows.append([d, ch, name, int(spend), imp, clk, orders, revenue])
        return rows
    for d in days:
        boost = sale_boost(d)
        prog = (d - days[0]).days / span
        for ch, name, start, end, ratio, share, cpm, c_lo, c_hi, p_off, decay in LONG_CAMPAIGNS:
            if d < start or (end and d > end):
                continue
            placed, canceled, returned, rev = sales[ch][d]
            valid = placed - canceled - returned
            if valid <= 0 or rnd.random() < p_off:
                continue  # shop nghỉ/không có đơn hợp lệ, hoặc chiến dịch nghỉ chạy hôm đó
            spend = int(round(rev * ratio * boost * rnd.uniform(0.8, 1.25), -3))
            if spend <= 0:
                continue
            imp = int(spend / (cpm * (1 + 0.35 * (boost - 1))) * 1000 * rnd.uniform(0.9, 1.1))
            clk = int(imp * rnd.uniform(c_lo, c_hi))
            left_o, left_r = pool.get((d, ch), (valid, rev))
            orders = min(left_o, int(round(valid * share * (1 - decay * prog) * rnd.uniform(0.75, 1.25))))
            revenue = 0
            if orders > 0:
                revenue = min(left_r, int(round(rev * orders / valid * rnd.uniform(0.9, 1.1), -3)))
            pool[(d, ch)] = (left_o - orders, left_r - revenue)
            rows.append([d, ch, name, spend, imp, clk, orders, revenue])
    return rows


FONT = "Arial"
NAVY = "1B1E3F"
f_base = Font(name=FONT, size=10)
f_bold = Font(name=FONT, size=10, bold=True)
f_head = Font(name=FONT, size=10, bold=True, color="FFFFFF")
f_input = Font(name=FONT, size=10, color="0000FF")
f_title = Font(name=FONT, size=14, bold=True, color=NAVY)
f_note = Font(name=FONT, size=9, italic=True, color="5D6782")
fill_head = PatternFill("solid", fgColor=NAVY)
fill_key = PatternFill("solid", fgColor="FFFF00")
fill_total = PatternFill("solid", fgColor="EEF0F6")
thin = Side(style="thin", color="D5D8E4")
box = Border(left=thin, right=thin, top=thin, bottom=thin)
NUM = "#,##0;(#,##0);-"
PCT = "0.0%;(0.0%);-"
DATE = "dd/mm/yyyy"
X = '0.00"x";(0.00"x");-'


def head(ws, row, labels, widths=None):
    for i, t in enumerate(labels, 1):
        c = ws.cell(row=row, column=i, value=t)
        c.font, c.fill, c.border = f_head, fill_head, box
        c.alignment = Alignment(horizontal="center", vertical="center", wrap_text=True)
    ws.row_dimensions[row].height = 32
    if widths:
        for i, w in enumerate(widths, 1):
            ws.column_dimensions[get_column_letter(i)].width = w


def style(c, fmt=None, inp=False, bold=False):
    c.font = f_input if inp else (f_bold if bold else f_base)
    c.border = box
    if fmt:
        c.number_format = fmt


def main(long_dir=None, out_dir=None):
    long_mode = bool(long_dir)
    sales, days = sales_from_files(long_dir)
    ads = build_ads(sales, days, long_mode)
    out_path = (Path(out_dir) if out_dir else HERE) / ("MO-PHONG_Theo-doi-quang-cao_2024-11_2026-11.xlsx" if long_mode else OUT.name)
    period = "26/11/2024 - 25/11/2026 (2 năm)" if long_mode else "01-15/11/2026"
    wb = openpyxl.Workbook()

    # ---- 1. Hướng dẫn (chỉ một cột chữ để trình nhập của Cerno không nhầm với bảng chi phí) ----
    g = wb.active
    g.title = "Hướng dẫn"
    g.column_dimensions["A"].width = 118
    src_note = ("Doanh số/đơn hàng lấy từ hai file đơn hàng mô phỏng 2 năm (tạo bằng generate_long.py); " if long_mode
                else "Doanh số/đơn hàng lấy từ hai file bán hàng mô phỏng cùng thư mục; ")
    lines = [
        (f"FILE THEO DÕI QUẢNG CÁO (MÔ PHỎNG) - Shopee và TikTok Shop, {period}", f_title),
        ("Đây là file MÔ PHỎNG. " + src_note + "số liệu quảng cáo là số bịa, KHÔNG phải số thật của sàn.", f_note),
        ("", f_base),
        ("CÁCH DÙNG", f_bold),
        ("1. Mỗi ngày, mở báo cáo của Shopee Ads / TikTok Ads, chép chi phí, lượt hiển thị, lượt nhấp, đơn và doanh thu quy cho quảng cáo vào tab 'Nhập liệu QC' (mỗi chiến dịch một dòng, chữ XANH DƯƠNG là ô nhập).", f_base),
        ("2. Tab 'Doanh số' ghi số đơn và doanh thu thật theo ngày/kênh (chữ xanh dương). Với số liệu thật, chép từ trang Đơn hàng/Lãi lỗ của Cerno hoặc từ file đơn của sàn.", f_base),
        (("3. Các tab 'Theo tháng', 'Theo ngày' và 'Theo kênh và chiến dịch' tự tính bằng công thức, không cần sửa. " if long_mode
          else "3. Các tab 'Theo ngày' và 'Theo kênh và chiến dịch' tự tính bằng công thức, không cần sửa. ")
         + "Ô nền VÀNG ở tab 'Theo kênh và chiến dịch' là giả định cần chỉnh theo shop của bạn.", f_base),
        ("", f_base),
        ("ĐƯA VÀO CERNO", f_bold),
        ("Vào trang Chi phí > khung 'Chi phí quảng cáo' > chọn file này > chọn tab 'Nhập liệu QC'. Cerno đọc cột Ngày, Kênh, Chi phí quảng cáo và tự cộng các chiến dịch cùng ngày; các cột còn lại chỉ để bạn theo dõi trong Excel.", f_base),
        ("Cerno chia chi phí của từng ngày cho các đơn của kênh đó trong ngày (ước tính theo doanh thu), nên các trang lãi sẽ trừ quảng cáo vào lãi. Muốn khớp, hãy tải kèm hai file đơn hàng 2 năm tương ứng." if long_mode
         else "Cerno chia chi phí của từng ngày cho các đơn của kênh đó trong ngày (ước tính theo doanh thu), nên các trang lãi sẽ trừ quảng cáo vào lãi.", f_base),
        ("", f_base),
        ("CÁCH ĐỌC CÁC CHỈ SỐ", f_bold),
        ("ROAS quảng cáo = doanh thu quy cho quảng cáo / chi phí quảng cáo. ROAS tổng = TOÀN BỘ doanh thu của kênh / chi phí quảng cáo (gồm cả đơn tự nhiên).", f_base),
        ("CPA = chi phí quảng cáo / số đơn quy cho quảng cáo. CTR = lượt nhấp / lượt hiển thị. CPC = chi phí / lượt nhấp.", f_base),
        ("ROAS hòa vốn = 1 / biên lãi gộp trước quảng cáo. Dưới mức này, mỗi đồng quảng cáo làm shop lỗ. Biên lãi mặc định 30% chỉ là giả định: hãy thay bằng biên lãi thật của bạn.", f_base),
        ("", f_base),
        ("LƯU Ý", f_bold),
        ("- Doanh số tính theo đơn hợp lệ: bỏ đơn hủy và đơn trả hàng/hoàn tiền; đơn đang giao/chờ lấy vẫn được tính. Doanh thu là giá bán sản phẩm sau giảm giá (chưa gồm phí ship).", f_base),
        ("- Số đơn/doanh thu 'quy cho quảng cáo' do nền tảng tự ghi nhận (thường theo cửa sổ 7 ngày) nên có thể lệch với đơn theo ngày đặt. Hãy xem theo tuần/tháng hơn là từng ngày.", f_base),
    ]
    if long_mode:
        lines += [
            ("- Chi phí quảng cáo mô phỏng chạy theo doanh thu: tăng vào ngày sale (9/9, 11/11, 12/12, Black Friday...), nghỉ khi shop nghỉ Tết. Chiến dịch 'Khám phá' bắt đầu từ 01/03/2025, 'Video Shop (Spark Ads)' từ 01/06/2025.", f_base),
            ("- Với 2 năm dữ liệu, hãy xem tab 'Theo tháng' để thấy xu hướng; 'GMV Max' được mô phỏng giảm hiệu quả dần theo thời gian (quảng cáo bị mòn).", f_base),
        ]
    for i, (t, fnt) in enumerate(lines, 1):
        c = g.cell(row=i, column=1, value=t)
        c.font = fnt
        c.alignment = Alignment(wrap_text=True, vertical="top")
    g.sheet_view.showGridLines = False

    # ---- 2. Nhập liệu QC ----
    n = wb.create_sheet("Nhập liệu QC")
    head(n, 1, ["Ngày", "Kênh", "Chiến dịch", "Chi phí quảng cáo (đồng)", "Lượt hiển thị", "Lượt nhấp", "Đơn từ quảng cáo",
                "Doanh thu từ quảng cáo (đồng)", "CTR", "CPC (đồng/nhấp)", "ROAS quảng cáo", "CPA (đồng/đơn)"],
         [12, 13, 36, 17, 14, 12, 14, 19, 9, 14, 13, 14])
    for i, (d, ch, name, spend, imp, clk, orders, rev) in enumerate(ads, 2):
        vals = [d, ch, name, spend, imp, clk, orders, rev]
        fmts = [DATE, None, None, NUM, NUM, NUM, NUM, NUM]
        for j, (v, f) in enumerate(zip(vals, fmts), 1):
            style(n.cell(row=i, column=j, value=v), f, inp=True)
        forms = [(f"=IFERROR(F{i}/E{i},0)", "0.00%;(0.00%);-"), (f"=IFERROR(D{i}/F{i},0)", NUM),
                 (f"=IFERROR(H{i}/D{i},0)", X), (f"=IFERROR(D{i}/G{i},0)", NUM)]
        for j, (v, f) in enumerate(forms, 9):
            style(n.cell(row=i, column=j, value=v), f)
    last = len(ads) + 1
    n.freeze_panes = "D2"
    n.auto_filter.ref = f"A1:L{last}"
    dv = DataValidation(type="list", formula1='"Shopee,TikTok Shop,Lazada,Tiki,Facebook"', allow_blank=False)
    n.add_data_validation(dv)
    dv.add(f"B2:B{last + 200}")
    NL = "'Nhập liệu QC'!"

    def rng(col):
        return f"{NL}${col}$2:${col}${last}"

    # ---- 3. Doanh số ----
    s = wb.create_sheet("Doanh số")
    head(s, 1, ["Ngày", "Kênh", "Đơn đặt", "Đơn hủy", "Đơn hoàn", "Đơn hợp lệ", "Doanh thu đơn hợp lệ (đồng)", "Tỷ lệ hủy + hoàn"],
         [12, 13, 11, 11, 11, 12, 24, 14])
    r = 2
    for d in days:
        for chn in ("Shopee", "TikTok Shop"):
            placed, canceled, returned, rev = sales[chn][d]
            style(s.cell(row=r, column=1, value=d), DATE, inp=True)
            style(s.cell(row=r, column=2, value=chn), None, inp=True)
            style(s.cell(row=r, column=3, value=placed), NUM, inp=True)
            style(s.cell(row=r, column=4, value=canceled), NUM, inp=True)
            style(s.cell(row=r, column=5, value=returned), NUM, inp=True)
            style(s.cell(row=r, column=6, value=f"=C{r}-D{r}-E{r}"), NUM)
            style(s.cell(row=r, column=7, value=rev), NUM, inp=True)
            style(s.cell(row=r, column=8, value=f"=IFERROR((D{r}+E{r})/C{r},0)"), PCT)
            r += 1
    s_last = r - 1
    if long_mode:
        src = "MO-PHONG_Shopee_Order.all.20241126_20261125.xlsx và MO-PHONG_TikTokShop_OrderSKUList_2024-11_2026-11.xlsx (tạo bằng generate_long.py)"
    else:
        src = "MO-PHONG_Shopee_Order.all.20261101_20261115.xlsx và MO-PHONG_TikTokShop_OrderSKUList_2026-11.xlsx"
    s.cell(row=r + 1, column=1, value=f"Nguồn: tính từ {src}. Doanh thu = cột 'Tổng giá bán (sản phẩm)' (Shopee) / 'SKU Subtotal After Discount' (TikTok). Đơn hủy = 'Đã hủy'/'Canceled'; đơn hoàn = 'Trả hàng/Hoàn tiền'/'Returned'.").font = f_note
    s.freeze_panes = "C2"
    s.auto_filter.ref = f"A1:H{s_last}"

    def srng(col):
        return f"'Doanh số'!${col}$2:${col}${s_last}"

    # ---- 4. Theo tháng (chỉ bản 2 năm) ----
    if long_mode:
        m = wb.create_sheet("Theo tháng")
        head(m, 1, ["Tháng", "Chi phí QC Shopee", "Chi phí QC TikTok", "Tổng chi phí QC", "Doanh thu Shopee", "Doanh thu TikTok",
                    "Tổng doanh thu", "Tỷ lệ QC / doanh thu", "ROAS tổng", "Đơn hợp lệ", "Chi phí QC mỗi đơn", "Đơn từ QC", "Doanh thu từ QC", "ROAS quảng cáo"],
             [11, 16, 16, 16, 16, 16, 16, 14, 11, 12, 16, 11, 16, 13])
        months = []
        cur = dt.date(days[0].year, days[0].month, 1)
        while cur <= days[-1]:
            months.append(cur)
            cur = dt.date(cur.year + (cur.month == 12), cur.month % 12 + 1, 1)
        D, SD = rng("A"), srng("A")
        for i, mo in enumerate(months, 2):
            style(m.cell(row=i, column=1, value=mo), "mm/yyyy")
            lo = f'">="&$A{i}'
            hi = f'"<"&EDATE($A{i},1)'
            def qs(col, chn):
                return f'=SUMIFS({rng(col)},{D},{lo},{D},{hi},{rng("B")},"{chn}")'
            def ss(col, chn):
                return f'=SUMIFS({srng(col)},{SD},{lo},{SD},{hi},{srng("B")},"{chn}")'
            style(m.cell(row=i, column=2, value=qs("D", "Shopee")), NUM)
            style(m.cell(row=i, column=3, value=qs("D", "TikTok Shop")), NUM)
            style(m.cell(row=i, column=4, value=f"=B{i}+C{i}"), NUM)
            style(m.cell(row=i, column=5, value=ss("G", "Shopee")), NUM)
            style(m.cell(row=i, column=6, value=ss("G", "TikTok Shop")), NUM)
            style(m.cell(row=i, column=7, value=f"=E{i}+F{i}"), NUM)
            style(m.cell(row=i, column=8, value=f"=IFERROR(D{i}/G{i},0)"), PCT)
            style(m.cell(row=i, column=9, value=f"=IFERROR(G{i}/D{i},0)"), X)
            style(m.cell(row=i, column=10, value=f'=SUMIFS({srng("F")},{SD},{lo},{SD},{hi})'), NUM)
            style(m.cell(row=i, column=11, value=f"=IFERROR(D{i}/J{i},0)"), NUM)
            style(m.cell(row=i, column=12, value=f'=SUMIFS({rng("G")},{D},{lo},{D},{hi})'), NUM)
            style(m.cell(row=i, column=13, value=f'=SUMIFS({rng("H")},{D},{lo},{D},{hi})'), NUM)
            style(m.cell(row=i, column=14, value=f"=IFERROR(M{i}/D{i},0)"), X)
        mr = len(months) + 2
        style(m.cell(row=mr, column=1, value="Tổng"), None, bold=True)
        for col in "BCDEFGJLM":
            style(m[f"{col}{mr}"], NUM, bold=True)
            m[f"{col}{mr}"] = f"=SUM({col}2:{col}{mr - 1})"
        for col, f_, fmt in (("H", f"=IFERROR(D{mr}/G{mr},0)", PCT), ("I", f"=IFERROR(G{mr}/D{mr},0)", X),
                             ("K", f"=IFERROR(D{mr}/J{mr},0)", NUM), ("N", f"=IFERROR(M{mr}/D{mr},0)", X)):
            style(m[f"{col}{mr}"], fmt, bold=True)
            m[f"{col}{mr}"] = f_
        for col in range(1, 15):
            m.cell(row=mr, column=col).fill = fill_total
        m.cell(row=mr + 1, column=1, value="Tháng 11/2024 chỉ có từ ngày 26 và tháng 11/2026 chỉ tới ngày 25 (khoảng dữ liệu mô phỏng).").font = f_note
        m.freeze_panes = "B2"
        bc = BarChart()
        bc.type = "col"
        bc.title = "Chi phí quảng cáo và doanh thu theo tháng (đồng)"
        bc.add_data(Reference(m, min_col=4, min_row=1, max_row=mr - 1), titles_from_data=True)
        bc.set_categories(Reference(m, min_col=1, min_row=2, max_row=mr - 1))
        bc.y_axis.title = "Chi phí quảng cáo"
        bc.x_axis.number_format = "mm/yy"
        lc = LineChart()
        lc.add_data(Reference(m, min_col=7, min_row=1, max_row=mr - 1), titles_from_data=True)
        lc.y_axis.axId = 200
        lc.y_axis.title = "Doanh thu"
        lc.y_axis.crosses = "max"
        bc += lc
        bc.roundedCorners = False
        bc.legend.position = "b"
        bc.legend.overlay = False
        bc.title.overlay = False
        bc.x_axis.delete = False
        bc.y_axis.delete = False
        lc.y_axis.delete = False
        bc.height, bc.width = 9, 28
        m.add_chart(bc, f"A{mr + 3}")
        rc = LineChart()
        rc.title = "ROAS theo tháng (doanh thu quy cho QC / chi phí QC)"
        rc.add_data(Reference(m, min_col=14, min_row=1, max_row=mr - 1), titles_from_data=True)
        rc.set_categories(Reference(m, min_col=1, min_row=2, max_row=mr - 1))
        rc.x_axis.number_format = "mm/yy"
        rc.roundedCorners = False
        rc.legend.position = "b"
        rc.legend.overlay = False
        rc.title.overlay = False
        rc.x_axis.delete = False
        rc.y_axis.delete = False
        rc.height, rc.width = 8, 28
        m.add_chart(rc, f"A{mr + 22}")

    # ---- 5. Theo ngày ----
    t = wb.create_sheet("Theo ngày")
    head(t, 1, ["Ngày", "Chi phí QC Shopee", "Chi phí QC TikTok", "Tổng chi phí QC", "Doanh thu Shopee", "Doanh thu TikTok",
                "Tổng doanh thu", "Tỷ lệ QC / doanh thu", "ROAS tổng", "Đơn hợp lệ", "Chi phí QC mỗi đơn"],
         [12, 16, 16, 16, 16, 16, 16, 14, 11, 12, 16])
    for k, d in enumerate(days, 2):
        style(t.cell(row=k, column=1, value=d), DATE)
        style(t.cell(row=k, column=2, value=f'=SUMIFS({rng("D")},{rng("A")},$A{k},{rng("B")},"Shopee")'), NUM)
        style(t.cell(row=k, column=3, value=f'=SUMIFS({rng("D")},{rng("A")},$A{k},{rng("B")},"TikTok Shop")'), NUM)
        style(t.cell(row=k, column=4, value=f"=B{k}+C{k}"), NUM)
        style(t.cell(row=k, column=5, value=f'=SUMIFS({srng("G")},{srng("A")},$A{k},{srng("B")},"Shopee")'), NUM)
        style(t.cell(row=k, column=6, value=f'=SUMIFS({srng("G")},{srng("A")},$A{k},{srng("B")},"TikTok Shop")'), NUM)
        style(t.cell(row=k, column=7, value=f"=E{k}+F{k}"), NUM)
        style(t.cell(row=k, column=8, value=f"=IFERROR(D{k}/G{k},0)"), PCT)
        style(t.cell(row=k, column=9, value=f"=IFERROR(G{k}/D{k},0)"), X)
        style(t.cell(row=k, column=10, value=f'=SUMIFS({srng("F")},{srng("A")},$A{k})'), NUM)
        style(t.cell(row=k, column=11, value=f"=IFERROR(D{k}/J{k},0)"), NUM)
    tr = len(days) + 2
    style(t.cell(row=tr, column=1, value="Tổng"), None, bold=True)
    for col in "BCDEFGJ":
        style(t[f"{col}{tr}"], NUM, bold=True)
        t[f"{col}{tr}"] = f"=SUM({col}2:{col}{tr - 1})"
    style(t[f"H{tr}"], PCT, bold=True)
    t[f"H{tr}"] = f"=IFERROR(D{tr}/G{tr},0)"
    style(t[f"I{tr}"], X, bold=True)
    t[f"I{tr}"] = f"=IFERROR(G{tr}/D{tr},0)"
    style(t[f"K{tr}"], NUM, bold=True)
    t[f"K{tr}"] = f"=IFERROR(D{tr}/J{tr},0)"
    for col in range(1, 12):
        t.cell(row=tr, column=col).fill = fill_total
    t.freeze_panes = "B2"
    if not long_mode:
        ch = BarChart()
        ch.type = "col"
        ch.title = "Chi phí quảng cáo và doanh thu theo ngày (đồng)"
        ch.add_data(Reference(t, min_col=4, min_row=1, max_row=tr - 1), titles_from_data=True)
        ch.set_categories(Reference(t, min_col=1, min_row=2, max_row=tr - 1))
        ch.y_axis.title = "Chi phí quảng cáo"
        ch.x_axis.number_format = "dd/mm"
        ln = LineChart()
        ln.add_data(Reference(t, min_col=7, min_row=1, max_row=tr - 1), titles_from_data=True)
        ln.y_axis.axId = 200
        ln.y_axis.title = "Doanh thu"
        ln.y_axis.crosses = "max"
        ch += ln
        ch.roundedCorners = False
        ch.legend.position = "b"
        ch.legend.overlay = False
        ch.title.overlay = False
        ch.x_axis.delete = False
        ch.y_axis.delete = False
        ln.y_axis.delete = False
        ch.height, ch.width = 9, 24
        t.add_chart(ch, f"A{tr + 3}")

    # ---- 6. Theo kênh và chiến dịch ----
    k = wb.create_sheet("Theo kênh và chiến dịch")
    for i, w in enumerate([34, 16, 14, 14, 14, 10, 14, 16, 12, 14, 14, 16, 30, 12, 12], 1):
        k.column_dimensions[get_column_letter(i)].width = w
    k["A1"] = "Giả định (ô vàng là ô cần chỉnh)"
    k["A1"].font = f_bold
    assum = [
        ("Biên lãi gộp trước quảng cáo", 0.30, PCT, "Giả định: giá bán trừ giá vốn và phí sàn, chia giá bán. Thay bằng số thật của shop."),
        ("ROAS hòa vốn", "=IFERROR(1/B2,0)", X, "Bằng 1 / biên lãi gộp. Dưới mức này mỗi đồng quảng cáo làm shop lỗ."),
        ("Hệ số 'tốt' (nhân với ROAS hòa vốn)", 1.3, "0.00", "Từ mức này trở lên coi là hiệu quả, có thể thử tăng ngân sách. Giả định."),
        ("Tỷ lệ quảng cáo / doanh thu tối đa", 0.15, PCT, "Giả định: mức chi quảng cáo trên doanh thu mà shop chấp nhận."),
    ]
    for i, (lab, val, fmt, note) in enumerate(assum, 2):
        k.cell(row=i, column=1, value=lab).font = f_base
        c = k.cell(row=i, column=2, value=val)
        c.number_format = fmt
        c.border = box
        is_formula = isinstance(val, str) and val.startswith("=")
        c.font = f_base if is_formula else f_input
        if not is_formula:
            c.fill = fill_key
        k.cell(row=i, column=3, value=note).font = f_note

    k["A7"] = "Theo kênh"
    k["A7"].font = f_bold
    cols = ["Kênh", "Chi phí QC (đồng)", "Lượt hiển thị", "Lượt nhấp", "CTR", "CPC (đồng)", "Đơn từ QC", "Doanh thu từ QC (đồng)",
            "ROAS quảng cáo", "CPA (đồng/đơn)", "Doanh thu cả kênh (đồng)", "Tỷ lệ QC / doanh thu", "ROAS tổng"]
    for i, tx in enumerate(cols, 1):
        c = k.cell(row=8, column=i, value=tx)
        c.font, c.fill, c.border = f_head, fill_head, box
        c.alignment = Alignment(horizontal="center", vertical="center", wrap_text=True)
    k.row_dimensions[8].height = 34
    NR = rng("B")
    for i, chn in enumerate(("Shopee", "TikTok Shop"), 9):
        style(k.cell(row=i, column=1, value=chn))
        def sumif(col):
            return f"=SUMIFS({rng(col)},{NR},$A{i})"
        style(k.cell(row=i, column=2, value=sumif("D")), NUM)
        style(k.cell(row=i, column=3, value=sumif("E")), NUM)
        style(k.cell(row=i, column=4, value=sumif("F")), NUM)
        style(k.cell(row=i, column=5, value=f"=IFERROR(D{i}/C{i},0)"), "0.00%;(0.00%);-")
        style(k.cell(row=i, column=6, value=f"=IFERROR(B{i}/D{i},0)"), NUM)
        style(k.cell(row=i, column=7, value=sumif("G")), NUM)
        style(k.cell(row=i, column=8, value=sumif("H")), NUM)
        style(k.cell(row=i, column=9, value=f"=IFERROR(H{i}/B{i},0)"), X)
        style(k.cell(row=i, column=10, value=f"=IFERROR(B{i}/G{i},0)"), NUM)
        style(k.cell(row=i, column=11, value=f'=SUMIFS({srng("G")},{srng("B")},$A{i})'), NUM)
        style(k.cell(row=i, column=12, value=f"=IFERROR(B{i}/K{i},0)"), PCT)
        style(k.cell(row=i, column=13, value=f"=IFERROR(K{i}/B{i},0)"), X)
    i = 11
    style(k.cell(row=i, column=1, value="Tổng"), None, bold=True)
    for col in "BCDGHK":
        style(k[f"{col}{i}"], NUM, bold=True)
        k[f"{col}{i}"] = f"=SUM({col}9:{col}10)"
    for col, f_, fmt in (("E", f"=IFERROR(D{i}/C{i},0)", "0.00%;(0.00%);-"), ("F", f"=IFERROR(B{i}/D{i},0)", NUM),
                         ("I", f"=IFERROR(H{i}/B{i},0)", X), ("J", f"=IFERROR(B{i}/G{i},0)", NUM),
                         ("L", f"=IFERROR(B{i}/K{i},0)", PCT), ("M", f"=IFERROR(K{i}/B{i},0)", X)):
        style(k[f"{col}{i}"], fmt, bold=True)
        k[f"{col}{i}"] = f_
    for col in range(1, 14):
        k.cell(row=i, column=col).fill = fill_total

    k["A13"] = "Theo chiến dịch"
    k["A13"].font = f_bold
    ccols = ["Chiến dịch", "Kênh", "Chi phí QC (đồng)", "Lượt hiển thị", "Lượt nhấp", "CTR", "Đơn từ QC", "Doanh thu từ QC (đồng)",
             "ROAS quảng cáo", "CPA (đồng/đơn)", "Tỷ trọng chi phí", "Đánh giá", "Gợi ý", "Chạy từ", "Chạy đến"]
    for j, tx in enumerate(ccols, 1):
        c = k.cell(row=14, column=j, value=tx)
        c.font, c.fill, c.border = f_head, fill_head, box
        c.alignment = Alignment(horizontal="center", vertical="center", wrap_text=True)
    k.row_dimensions[14].height = 34
    CR = rng("C")
    camps = [(c[0], c[1]) for c in (LONG_CAMPAIGNS if long_mode else CAMPAIGNS)]
    for idx, (chn, name) in enumerate(camps, 15):
        style(k.cell(row=idx, column=1, value=name), None, inp=True)
        style(k.cell(row=idx, column=2, value=chn), None, inp=True)
        def sc(col):
            return f"=SUMIFS({rng(col)},{CR},$A{idx})"
        style(k.cell(row=idx, column=3, value=sc("D")), NUM)
        style(k.cell(row=idx, column=4, value=sc("E")), NUM)
        style(k.cell(row=idx, column=5, value=sc("F")), NUM)
        style(k.cell(row=idx, column=6, value=f"=IFERROR(E{idx}/D{idx},0)"), "0.00%;(0.00%);-")
        style(k.cell(row=idx, column=7, value=sc("G")), NUM)
        style(k.cell(row=idx, column=8, value=sc("H")), NUM)
        style(k.cell(row=idx, column=9, value=f"=IFERROR(H{idx}/C{idx},0)"), X)
        style(k.cell(row=idx, column=10, value=f"=IFERROR(C{idx}/G{idx},0)"), NUM)
        style(k.cell(row=idx, column=11, value=f"=IFERROR(C{idx}/$B$11,0)"), PCT)
        style(k.cell(row=idx, column=12, value=f'=IF(C{idx}=0,"Chưa chạy",IF(I{idx}>=$B$3*$B$4,"Tốt",IF(I{idx}>=$B$3,"Tạm ổn","Lỗ")))'))
        style(k.cell(row=idx, column=13, value=(
            f'=IF(C{idx}=0,"",IF(I{idx}>=$B$3*$B$4,"Thử tăng ngân sách từ từ",IF(I{idx}>=$B$3,"Giữ nguyên, theo dõi thêm","Giảm ngân sách hoặc sửa nội dung/giá")))')))
        k.cell(row=idx, column=13).alignment = Alignment(wrap_text=True)
        style(k.cell(row=idx, column=14, value=f"=_xlfn.MINIFS({rng('A')},{CR},$A{idx})"), DATE)
        style(k.cell(row=idx, column=15, value=f"=_xlfn.MAXIFS({rng('A')},{CR},$A{idx})"), DATE)
    k["A20"] = "Mức chi quảng cáo trên doanh thu của cả shop"
    k["A20"].font = f_base
    k["B20"] = "=IFERROR(B11/K11,0)"
    style(k["B20"], PCT)
    k["C20"] = '=IF(B20>B5,"Vượt mức tối đa","Trong mức cho phép")'
    k["C20"].font = f_bold
    k["A22"] = ("Lưu ý: đánh giá dựa trên giả định biên lãi ở ô B2 và doanh thu nền tảng quy cho quảng cáo. "
                "Chiến dịch có ROAS thấp có thể vẫn kéo đơn tự nhiên; xem thêm cột 'ROAS tổng' của kênh trước khi cắt.")
    k["A22"].font = f_note
    k.freeze_panes = "A2"

    for w in wb.worksheets:
        w.sheet_properties.tabColor = NAVY if w.title == "Hướng dẫn" else "6D5EFC"
    wb.save(out_path)
    print("saved", out_path, f"({len(ads)} dòng quảng cáo)")


if __name__ == "__main__":
    args = sys.argv[1:]
    if args and args[0] == "--long":
        if len(args) < 2:
            sys.exit("Thiếu thư mục chứa 2 file đơn hàng dài (kết quả của generate_long.py).")
        main(args[1], args[2] if len(args) > 2 else None)
    else:
        main()
