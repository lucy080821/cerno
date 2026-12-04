import s from "../../app/landing.module.css";

/**
 * Minh họa dòng dữ liệu: 3 nhánh đầu vào (mạng xã hội, Google Sheets, file bán hàng tải lên) → Cerno → 3 nhánh đầu ra
 * (dashboard, báo cáo, phân tích). Thuần SVG + CSS, không JS, chỉ để trang trí (aria-hidden). Các chấm chạy dùng SMIL;
 * tắt bằng CSS khi người dùng chọn giảm chuyển động.
 */

const CARD_W = 230;
const CARD_H = 92;
const LEFT_X = 20;
const RIGHT_X = 710;
const ROWS = [14, 124, 234]; // y của ba thẻ
const CY = 170; // tâm dọc (trùng tâm thẻ giữa)
const IN_X = 420; // điểm các nhánh đầu vào chạm Cerno
const OUT_X = 540; // điểm các nhánh đầu ra rời Cerno

const midY = (y: number) => y + CARD_H / 2;

/** Đường cong mượt từ thẻ tới Cerno (và ngược lại). */
const inPath = (y: number) => `M${LEFT_X + CARD_W} ${midY(y)} C 330 ${midY(y)}, 340 ${CY}, ${IN_X} ${CY}`;
const outPath = (y: number) => `M${OUT_X} ${CY} C 620 ${CY}, 610 ${midY(y)}, ${RIGHT_X} ${midY(y)}`;

function Dot({ path, begin }: { path: string; begin: string }) {
  return (
    <circle r="5" className={s.flowDot}>
      <animateMotion dur="2.6s" begin={begin} repeatCount="indefinite" path={path} />
    </circle>
  );
}

function Card({ x, y, title, sub, children }: { x: number; y: number; title: string; sub: string; children: React.ReactNode }) {
  return (
    <g>
      <rect x={x} y={y} width={CARD_W} height={CARD_H} rx="16" className={s.flowCard} />
      <g transform={`translate(${x + 16} ${y + 16})`}>{children}</g>
      <text x={x + 76} y={y + 42} className={s.flowName}>{title}</text>
      <text x={x + 76} y={y + 62} className={s.flowSub}>{sub}</text>
    </g>
  );
}

export function FlowDiagram() {
  return (
    <svg className={s.flow} viewBox="0 0 960 340" role="img" aria-hidden focusable="false">
      <defs>
        <linearGradient id="fl-c" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#6d5efc" />
          <stop offset="1" stopColor="#19c3b1" />
        </linearGradient>
        <linearGradient id="fl-bar" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#19c3b1" />
          <stop offset="1" stopColor="#6d5efc" />
        </linearGradient>
      </defs>

      {/* đường nối + chấm chạy */}
      {ROWS.map((y, i) => (
        <g key={y}>
          <path d={inPath(y)} className={s.flowLine} />
          <path d={outPath(y)} className={s.flowLine} />
          <Dot path={inPath(y)} begin={`${i * 0.55}s`} />
          <Dot path={inPath(y)} begin={`${i * 0.55 + 1.3}s`} />
          <Dot path={outPath(y)} begin={`${i * 0.55 + 0.4}s`} />
          <Dot path={outPath(y)} begin={`${i * 0.55 + 1.7}s`} />
        </g>
      ))}

      {/* Đầu vào 1: mạng xã hội */}
      <Card x={LEFT_X} y={ROWS[0]} title="Mạng xã hội" sub="YouTube, TikTok…">
        <rect x="0" y="4" width="34" height="24" rx="7" fill="#ff3b3b" />
        <path d="M13 10 L24 16 L13 22 Z" fill="#fff" />
        <rect x="16" y="32" width="26" height="26" rx="7" fill="#14162b" />
        <path d="M30 40 V50 a3.6 3.6 0 1 1 -3.6 -3.6 M30 40 c0.6 3 2.4 4.2 5 4.4" fill="none" stroke="#19c3b1" strokeWidth="2.4" strokeLinecap="round" />
      </Card>

      {/* Đầu vào 2: Google Sheets */}
      <Card x={LEFT_X} y={ROWS[1]} title="Google Sheets" sub="Tự cập nhật">
        {[0, 1, 2].map((r) =>
          [0, 1, 2].map((c) => (
            <rect
              key={`${r}-${c}`}
              x={c * 18}
              y={r * 20}
              width="15"
              height="17"
              rx="3.5"
              className={r === 0 ? s.cellHead : s.cell}
              style={{ animationDelay: `${(r * 3 + c) * 0.18}s` }}
            />
          )),
        )}
      </Card>

      {/* Đầu vào 3: file bán hàng tải lên */}
      <Card x={LEFT_X} y={ROWS[2]} title="File bán hàng" sub="Excel, CSV tải lên">
        <path d="M6 0 H34 L46 12 V58 H6 Z" className={s.fileBody} />
        <path d="M34 0 V12 H46" className={s.fileFold} />
        <rect x="6" y="36" width="40" height="16" rx="3" fill="url(#fl-c)" />
        <text x="26" y="48" textAnchor="middle" className={s.fileText}>XLSX</text>
        <rect x="13" y="19" width="20" height="3.5" rx="1.75" className={s.cell} />
        <rect x="13" y="26" width="26" height="3.5" rx="1.75" className={s.cell} />
      </Card>

      {/* Cerno xử lý */}
      <g>
        <circle cx="480" cy={CY} r="64" className={s.flowRing} />
        <circle cx="480" cy={CY} r="64" className={`${s.flowRing} ${s.flowRing2}`} />
        <rect x="428" y={CY - 52} width="104" height="104" rx="24" fill="#14162b" stroke="rgba(20,22,43,0.14)" />
        <path d={`M502 ${CY - 20}A26 26 0 1 0 502 ${CY + 20}`} fill="none" stroke="url(#fl-c)" strokeWidth="10" strokeLinecap="round" />
        <circle cx="490" cy={CY} r="7" fill="#19c3b1" />
        <text x="480" y={CY + 100} textAnchor="middle" className={s.flowLabel}>Cerno tự đọc và tính</text>
      </g>

      {/* Đầu ra 1: dashboard */}
      <Card x={RIGHT_X} y={ROWS[0]} title="Dashboard" sub="Biểu đồ tương tác">
        {[0, 1, 2, 3].map((i) => (
          <rect
            key={i}
            x={i * 14}
            y="0"
            width="10"
            height="58"
            rx="3"
            fill="url(#fl-bar)"
            className={s.bar}
            style={{ animationDelay: `${i * 0.25}s` }}
          />
        ))}
      </Card>

      {/* Đầu ra 2: báo cáo */}
      <Card x={RIGHT_X} y={ROWS[1]} title="Báo cáo" sub="Email, Telegram">
        <rect x="4" y="0" width="46" height="58" rx="7" className={s.fileBody} />
        <rect x="12" y="10" width="22" height="5" rx="2.5" fill="url(#fl-c)" />
        <rect x="12" y="22" width="30" height="4" rx="2" className={s.cell} />
        <rect x="12" y="31" width="26" height="4" rx="2" className={s.cell} />
        <rect x="12" y="40" width="30" height="4" rx="2" className={s.cell} />
      </Card>

      {/* Đầu ra 3: phân tích */}
      <Card x={RIGHT_X} y={ROWS[2]} title="Phân tích" sub="Nhận định, gợi ý">
        <path d="M2 50 L16 34 L28 42 L50 10" fill="none" stroke="url(#fl-c)" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" />
        <circle cx="50" cy="10" r="5" fill="#19c3b1" />
      </Card>
    </svg>
  );
}
