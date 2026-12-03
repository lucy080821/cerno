"""Tạo file THEO DÕI QUẢNG CÁO mô phỏng, khớp với hai file bán hàng mô phỏng cùng thư mục.

Chạy: python3 -I generate_ads.py   (cần openpyxl; sau đó chạy recalc của skill xlsx/LibreOffice để có giá trị tính sẵn)
Doanh số theo ngày/kênh được TÍNH LẠI từ hai file bán hàng mô phỏng; số liệu quảng cáo (chi phí, hiển thị, nhấp,
đơn/doanh thu từ quảng cáo) là số BỊA tất định (hạt giống cố định), đảm bảo không vượt doanh số thật của ngày đó.
"""
import collections
import datetime as dt
import random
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

DAYS = [dt.date(2026, 11, d) for d in range(1, 16)]


def sales_from_files():
    """{kênh: {ngày: (đơn đặt, đơn hủy, doanh thu đơn hợp lệ)}}"""
    out = {"Shopee": {}, "TikTok Shop": {}}
    ws = openpyxl.load_workbook(SHOPEE, data_only=True).active
    rows = list(ws.iter_rows(values_only=True))
    ix = {k: i for i, k in enumerate(rows[0])}
    placed = collections.defaultdict(set)
    valid = collections.defaultdict(set)
    rev = collections.defaultdict(int)
    for x in rows[1:]:
        day = dt.date.fromisoformat(x[ix["Ngày đặt hàng"]][:10])
        placed[day].add(x[0])
        if x[ix["Trạng Thái Đơn Hàng"]] != "Đã hủy":
            valid[day].add(x[0])
            rev[day] += x[ix["Tổng giá bán (sản phẩm)"]]
    for d in DAYS:
        out["Shopee"][d] = (len(placed[d]), len(placed[d]) - len(valid[d]), rev[d])
    ws = openpyxl.load_workbook(TIKTOK, data_only=True).active
    rows = list(ws.iter_rows(values_only=True))
    ix = {k: i for i, k in enumerate(rows[0])}
    placed = collections.defaultdict(set)
    valid = collections.defaultdict(set)
    rev = collections.defaultdict(int)
    for x in rows[2:]:  # dòng 2 là hàng mô tả cột
        t = x[ix["Created Time"]]
        day = dt.date(int(t[6:10]), int(t[3:5]), int(t[0:2]))
        placed[day].add(x[0])
        if x[ix["Order Status"]] != "Canceled":
            valid[day].add(x[0])
            rev[day] += x[ix["SKU Subtotal After Discount"]]
    for d in DAYS:
        out["TikTok Shop"][d] = (len(placed[d]), len(placed[d]) - len(valid[d]), rev[d])
    return out


# (kênh, chiến dịch, chi/ngày thấp, cao, CPM đồng/1000 hiển thị, CTR thấp, cao, tỷ lệ đơn quy cho QC, chia đơn)
CAMPAIGNS = [
    ("Shopee", "Shopee Ads - Tìm kiếm sản phẩm", 45000, 85000, 32000, 0.016, 0.026, 0.65),
    ("Shopee", "Shopee Ads - Khám phá (gợi ý)", 25000, 50000, 24000, 0.008, 0.015, 0.25),
    ("TikTok Shop", "TikTok Ads - GMV Max", 60000, 110000, 38000, 0.012, 0.020, 0.55),
    ("TikTok Shop", "TikTok Ads - Video Shop (Spark Ads)", 50000, 95000, 30000, 0.006, 0.011, 0.22),
]


def build_ads(sales):
    rnd = random.Random(20261101)
    rows = []
    for d in DAYS:
        for ch, name, lo, hi, cpm, c_lo, c_hi, share in CAMPAIGNS:
            spend = round(rnd.uniform(lo, hi), -3)
            imp = int(spend / cpm * 1000 * rnd.uniform(0.9, 1.1))
            clk = int(imp * rnd.uniform(c_lo, c_hi))
            placed, canceled, rev = sales[ch][d]
            valid = placed - canceled
            rows.append([d, ch, name, int(spend), imp, clk, valid, rev, share])
    # gán đơn/doanh thu quy cho quảng cáo, tổng các chiến dịch cùng kênh/ngày không vượt doanh số thật
    out = []
    pool = {}
    for r in rows:
        d, ch, name, spend, imp, clk, valid, rev, share = r
        key = (d, ch)
        left_o, left_r = pool.get(key, (valid, rev))
        orders = min(left_o, round(valid * share * rnd.uniform(0.7, 1.2)))
        revenue = 0
        if orders > 0 and valid > 0:
            revenue = min(left_r, int(round(rev * orders / valid * rnd.uniform(0.85, 1.1), -3)))
        pool[key] = (left_o - orders, left_r - revenue)
        out.append([d, ch, name, spend, imp, clk, orders, revenue])
    return out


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


def main():
    sales = sales_from_files()
    ads = build_ads(sales)
    wb = openpyxl.Workbook()

    # ---- 1. Hướng dẫn (chỉ một cột chữ để trình nhập của Cerno không nhầm với bảng chi phí) ----
    g = wb.active
    g.title = "Hướng dẫn"
    g.column_dimensions["A"].width = 118
    lines = [
        ("FILE THEO DÕI QUẢNG CÁO (MÔ PHỎNG) - Shopee và TikTok Shop, 01-15/11/2026", f_title),
        ("Đây là file MÔ PHỎNG. Doanh số/đơn hàng lấy từ hai file bán hàng mô phỏng cùng thư mục; số liệu quảng cáo là số bịa, KHÔNG phải số thật của sàn.", f_note),
        ("", f_base),
        ("CÁCH DÙNG", f_bold),
        ("1. Mỗi ngày, mở báo cáo của Shopee Ads / TikTok Ads, chép chi phí, lượt hiển thị, lượt nhấp, đơn và doanh thu quy cho quảng cáo vào tab 'Nhập liệu QC' (mỗi chiến dịch một dòng, chữ XANH DƯƠNG là ô nhập).", f_base),
        ("2. Tab 'Doanh số' ghi số đơn và doanh thu thật theo ngày/kênh (chữ xanh dương). Với số liệu thật, chép từ trang Đơn hàng/Lãi lỗ của Cerno hoặc từ file đơn của sàn.", f_base),
        ("3. Các tab 'Theo ngày' và 'Theo kênh và chiến dịch' tự tính bằng công thức, không cần sửa. Ô nền VÀNG ở tab 'Theo kênh và chiến dịch' là giả định cần chỉnh theo shop của bạn.", f_base),
        ("", f_base),
        ("ĐƯA VÀO CERNO", f_bold),
        ("Vào trang Chi phí > khung 'Chi phí quảng cáo' > chọn file này > chọn tab 'Nhập liệu QC'. Cerno đọc cột Ngày, Kênh, Chi phí quảng cáo và tự cộng các chiến dịch cùng ngày; các cột còn lại chỉ để bạn theo dõi trong Excel.", f_base),
        ("Cerno chia chi phí của từng ngày cho các đơn của kênh đó trong ngày (ước tính theo doanh thu), nên các trang lãi sẽ trừ quảng cáo vào lãi.", f_base),
        ("", f_base),
        ("CÁCH ĐỌC CÁC CHỈ SỐ", f_bold),
        ("ROAS quảng cáo = doanh thu quy cho quảng cáo / chi phí quảng cáo. ROAS tổng = TOÀN BỘ doanh thu của kênh / chi phí quảng cáo (gồm cả đơn tự nhiên).", f_base),
        ("CPA = chi phí quảng cáo / số đơn quy cho quảng cáo. CTR = lượt nhấp / lượt hiển thị. CPC = chi phí / lượt nhấp.", f_base),
        ("ROAS hòa vốn = 1 / biên lãi gộp trước quảng cáo. Dưới mức này, mỗi đồng quảng cáo làm shop lỗ. Biên lãi mặc định 30% chỉ là giả định: hãy thay bằng biên lãi thật của bạn.", f_base),
        ("", f_base),
        ("LƯU Ý", f_bold),
        ("- Doanh số tính theo đơn không hủy; đơn đang giao/chờ lấy vẫn được tính. Chưa trừ đơn hoàn trả. Số liệu cùng quy ước với dashboard 'Bán hàng đa kênh' của Cerno.", f_base),
        ("- Số đơn/doanh thu 'quy cho quảng cáo' do nền tảng tự ghi nhận (thường theo cửa sổ 7 ngày) nên có thể lệch với đơn theo ngày đặt. Hãy xem theo tuần/tháng hơn là từng ngày.", f_base),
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
            c = n.cell(row=i, column=j, value=v)
            style(c, f, inp=True)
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
    NL = f"'Nhập liệu QC'!"

    # ---- 3. Doanh số ----
    s = wb.create_sheet("Doanh số")
    head(s, 1, ["Ngày", "Kênh", "Đơn đặt", "Đơn hủy", "Đơn hợp lệ", "Doanh thu đơn hợp lệ (đồng)", "Tỷ lệ hủy"],
         [12, 13, 11, 11, 12, 24, 11])
    r = 2
    for d in DAYS:
        for ch in ("Shopee", "TikTok Shop"):
            placed, canceled, rev = sales[ch][d]
            style(s.cell(row=r, column=1, value=d), DATE, inp=True)
            style(s.cell(row=r, column=2, value=ch), None, inp=True)
            style(s.cell(row=r, column=3, value=placed), NUM, inp=True)
            style(s.cell(row=r, column=4, value=canceled), NUM, inp=True)
            style(s.cell(row=r, column=5, value=f"=C{r}-D{r}"), NUM)
            style(s.cell(row=r, column=6, value=rev), NUM, inp=True)
            style(s.cell(row=r, column=7, value=f"=IFERROR(D{r}/C{r},0)"), PCT)
            r += 1
    s_last = r - 1
    s.cell(row=r + 1, column=1, value="Nguồn: tính từ MO-PHONG_Shopee_Order.all.20261101_20261115.xlsx (cột 'Tổng giá bán (sản phẩm)') và MO-PHONG_TikTokShop_OrderSKUList_2026-11.xlsx (cột 'SKU Subtotal After Discount'); đơn hủy = Trạng thái 'Đã hủy' / 'Canceled'.").font = f_note
    s.freeze_panes = "C2"
    SL = "'Doanh số'!"

    # ---- 4. Theo ngày ----
    t = wb.create_sheet("Theo ngày")
    head(t, 1, ["Ngày", "Chi phí QC Shopee", "Chi phí QC TikTok", "Tổng chi phí QC", "Doanh thu Shopee", "Doanh thu TikTok",
                "Tổng doanh thu", "Tỷ lệ QC / doanh thu", "ROAS tổng", "Đơn hợp lệ", "Chi phí QC mỗi đơn"],
         [12, 16, 16, 16, 16, 16, 16, 14, 11, 12, 16])
    for k, d in enumerate(DAYS, 2):
        style(t.cell(row=k, column=1, value=d), DATE)
        style(t.cell(row=k, column=2, value=f'=SUMIFS({NL}$D:$D,{NL}$A:$A,$A{k},{NL}$B:$B,"Shopee")'), NUM)
        style(t.cell(row=k, column=3, value=f'=SUMIFS({NL}$D:$D,{NL}$A:$A,$A{k},{NL}$B:$B,"TikTok Shop")'), NUM)
        style(t.cell(row=k, column=4, value=f"=B{k}+C{k}"), NUM)
        style(t.cell(row=k, column=5, value=f'=SUMIFS({SL}$F:$F,{SL}$A:$A,$A{k},{SL}$B:$B,"Shopee")'), NUM)
        style(t.cell(row=k, column=6, value=f'=SUMIFS({SL}$F:$F,{SL}$A:$A,$A{k},{SL}$B:$B,"TikTok Shop")'), NUM)
        style(t.cell(row=k, column=7, value=f"=E{k}+F{k}"), NUM)
        style(t.cell(row=k, column=8, value=f"=IFERROR(D{k}/G{k},0)"), PCT)
        style(t.cell(row=k, column=9, value=f"=IFERROR(G{k}/D{k},0)"), X)
        style(t.cell(row=k, column=10, value=f"=SUMIFS({SL}$E:$E,{SL}$A:$A,$A{k})"), NUM)
        style(t.cell(row=k, column=11, value=f"=IFERROR(D{k}/J{k},0)"), NUM)
    tr = len(DAYS) + 2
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

    # ---- 5. Theo kênh và chiến dịch ----
    k = wb.create_sheet("Theo kênh và chiến dịch")
    widths = [34, 16, 14, 14, 14, 10, 14, 16, 12, 14, 14, 16, 16]
    for i, w in enumerate(widths, 1):
        k.column_dimensions[get_column_letter(i)].width = w
    k["A1"] = "Giả định (ô vàng là ô cần chỉnh)"
    k["A1"].font = f_bold
    assum = [
        ("Biên lãi gộp trước quảng cáo", 0.30, PCT, "Giả định: giá bán trừ giá vốn và phí sàn, chia giá bán. Thay bằng số thật của shop."),
        ("ROAS hòa vốn", "=IFERROR(1/B2,0)", X, "Bằng 1 / biên lãi gộp. Dưới mức này mỗi đồng quảng cáo làm shop lỗ."),
        ("Hệ số 'tốt' (nhân với ROAS hòa vốn)", 1.3, "0.00", "Từ mức này trở lên coi là hiệu quả, có thể thử tăng ngân sách. Giả định."),
        ("Tỷ lệ quảng cáo / doanh thu tối đa", 0.15, PCT, "Giả định: mức chi quảng cáo trên doanh thu mà shop chấp nhận."),
    ]
    # đặt giả định ở hàng 2-5 (A nhãn, B giá trị, C ghi chú)
    for i, (lab, val, fmt, note) in enumerate(assum, 2):
        k.cell(row=i, column=1, value=lab).font = f_base
        c = k.cell(row=i, column=2, value=val)
        c.number_format = fmt
        c.border = box
        c.font = f_input if not (isinstance(val, str) and val.startswith("=")) else f_base
        if not (isinstance(val, str) and val.startswith("=")):
            c.fill = fill_key
        k.cell(row=i, column=3, value=note).font = f_note
    # B2 biên lãi, B3 hòa vốn, B4 hệ số tốt, B5 tỷ lệ tối đa

    k["A7"] = "Theo kênh"
    k["A7"].font = f_bold
    cols = ["Kênh", "Chi phí QC (đồng)", "Lượt hiển thị", "Lượt nhấp", "CTR", "CPC (đồng)", "Đơn từ QC", "Doanh thu từ QC (đồng)",
            "ROAS quảng cáo", "CPA (đồng/đơn)", "Doanh thu cả kênh (đồng)", "Tỷ lệ QC / doanh thu", "ROAS tổng"]
    for i, tx in enumerate(cols, 1):
        c = k.cell(row=8, column=i, value=tx)
        c.font, c.fill, c.border = f_head, fill_head, box
        c.alignment = Alignment(horizontal="center", vertical="center", wrap_text=True)
    k.row_dimensions[8].height = 34
    NR = f"{NL}$B$2:$B${last}"

    def rng(col):
        return f"{NL}${col}$2:${col}${last}"

    channel_rows = {}
    for i, chn in enumerate(("Shopee", "TikTok Shop"), 9):
        channel_rows[chn] = i
        style(k.cell(row=i, column=1, value=chn))
        def sumif(col):
            return f'=SUMIFS({rng(col)},{NR},$A{i})'
        style(k.cell(row=i, column=2, value=sumif("D")), NUM)
        style(k.cell(row=i, column=3, value=sumif("E")), NUM)
        style(k.cell(row=i, column=4, value=sumif("F")), NUM)
        style(k.cell(row=i, column=5, value=f"=IFERROR(D{i}/C{i},0)"), "0.00%;(0.00%);-")
        style(k.cell(row=i, column=6, value=f"=IFERROR(B{i}/D{i},0)"), NUM)
        style(k.cell(row=i, column=7, value=sumif("G")), NUM)
        style(k.cell(row=i, column=8, value=sumif("H")), NUM)
        style(k.cell(row=i, column=9, value=f"=IFERROR(H{i}/B{i},0)"), X)
        style(k.cell(row=i, column=10, value=f"=IFERROR(B{i}/G{i},0)"), NUM)
        style(k.cell(row=i, column=11, value=f'=SUMIFS({SL}$F$2:$F${s_last},{SL}$B$2:$B${s_last},$A{i})'), NUM)
        style(k.cell(row=i, column=12, value=f"=IFERROR(B{i}/K{i},0)"), PCT)
        style(k.cell(row=i, column=13, value=f"=IFERROR(K{i}/B{i},0)"), X)
    i = 11
    style(k.cell(row=i, column=1, value="Tổng"), None, bold=True)
    for col in "BCDGHK":
        style(k[f"{col}{i}"], NUM, bold=True)
        k[f"{col}{i}"] = f"=SUM({col}9:{col}10)"
    style(k[f"E{i}"], "0.00%;(0.00%);-", bold=True); k[f"E{i}"] = f"=IFERROR(D{i}/C{i},0)"
    style(k[f"F{i}"], NUM, bold=True); k[f"F{i}"] = f"=IFERROR(B{i}/D{i},0)"
    style(k[f"I{i}"], X, bold=True); k[f"I{i}"] = f"=IFERROR(H{i}/B{i},0)"
    style(k[f"J{i}"], NUM, bold=True); k[f"J{i}"] = f"=IFERROR(B{i}/G{i},0)"
    style(k[f"L{i}"], PCT, bold=True); k[f"L{i}"] = f"=IFERROR(B{i}/K{i},0)"
    style(k[f"M{i}"], X, bold=True); k[f"M{i}"] = f"=IFERROR(K{i}/B{i},0)"
    for col in range(1, 14):
        k.cell(row=i, column=col).fill = fill_total

    k["A13"] = "Theo chiến dịch"
    k["A13"].font = f_bold
    ccols = ["Chiến dịch", "Kênh", "Chi phí QC (đồng)", "Lượt hiển thị", "Lượt nhấp", "CTR", "Đơn từ QC", "Doanh thu từ QC (đồng)",
             "ROAS quảng cáo", "CPA (đồng/đơn)", "Tỷ trọng chi phí", "Đánh giá", "Gợi ý"]
    for j, tx in enumerate(ccols, 1):
        c = k.cell(row=14, column=j, value=tx)
        c.font, c.fill, c.border = f_head, fill_head, box
        c.alignment = Alignment(horizontal="center", vertical="center", wrap_text=True)
    k.row_dimensions[14].height = 34
    CR = f"{NL}$C$2:$C${last}"
    for idx, (chn, name, *_rest) in enumerate(CAMPAIGNS, 15):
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
    k.column_dimensions["M"].width = 30
    k["A20"] = "Mức chi quảng cáo trên doanh thu của cả shop"
    k["A20"].font = f_base
    k["B20"] = "=IFERROR(B11/K11,0)"
    k["B20"].number_format = PCT
    style(k["B20"], PCT)
    k["C20"] = '=IF(B20>B5,"Vượt mức tối đa","Trong mức cho phép")'
    k["C20"].font = f_bold
    k["A22"] = ("Lưu ý: đánh giá dựa trên giả định biên lãi ở ô B2 và doanh thu nền tảng quy cho quảng cáo. "
                "Chiến dịch có ROAS thấp có thể vẫn kéo đơn tự nhiên; xem thêm cột 'ROAS tổng' của kênh trước khi cắt.")
    k["A22"].font = f_note
    k.freeze_panes = "A2"

    for w in wb.worksheets:
        w.sheet_properties.tabColor = NAVY if w.title in ("Hướng dẫn",) else "6D5EFC"
    wb.save(OUT)
    print("saved", OUT)


if __name__ == "__main__":
    main()
