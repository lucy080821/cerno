import type { ReactNode } from "react";

/**
 * Biểu tượng ứng dụng tự vẽ (phẳng, hai tông cùng màu nhấn), dùng trên ô vuông trắng của bảng chọn ứng dụng.
 * `c` = màu nhấn, nhạt đi bằng độ trong suốt để không phải tính màu.
 */
export type AppIconId = "ecom" | "ad" | "social" | "digital" | "dashboard" | "ai";

function Svg({ children }: { children: ReactNode }) {
  return (
    <svg viewBox="0 0 48 48" width="100%" height="100%" fill="none" aria-hidden>
      {children}
    </svg>
  );
}

export function AppIcon({ id, c }: { id: AppIconId; c: string }) {
  switch (id) {
    case "ecom":
      return (
        <Svg>
          <path d="M9 16h30l-2.4 22a3 3 0 0 1-3 2.6H14.4a3 3 0 0 1-3-2.6L9 16z" fill={c} opacity=".18" />
          <path d="M9 16h30l-2.4 22a3 3 0 0 1-3 2.6H14.4a3 3 0 0 1-3-2.6L9 16z" stroke={c} strokeWidth="2.6" strokeLinejoin="round" />
          <path d="M17 20v-4a7 7 0 0 1 14 0v4" stroke={c} strokeWidth="2.6" strokeLinecap="round" />
          <circle cx="17" cy="23" r="1.8" fill={c} />
          <circle cx="31" cy="23" r="1.8" fill={c} />
        </Svg>
      );
    case "ad":
      return (
        <Svg>
          <circle cx="22" cy="26" r="15" fill={c} opacity=".16" />
          <circle cx="22" cy="26" r="15" stroke={c} strokeWidth="2.6" />
          <circle cx="22" cy="26" r="8.5" stroke={c} strokeWidth="2.6" />
          <circle cx="22" cy="26" r="2.6" fill={c} />
          <path d="M23 25l15-15M38 10v7M38 10h-7" stroke={c} strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
        </Svg>
      );
    case "social":
      return (
        <Svg>
          <path d="M8 10h32a3 3 0 0 1 3 3v16a3 3 0 0 1-3 3H22l-8 7v-7H8a3 3 0 0 1-3-3V13a3 3 0 0 1 3-3z" fill={c} opacity=".18" />
          <path d="M8 10h32a3 3 0 0 1 3 3v16a3 3 0 0 1-3 3H22l-8 7v-7H8a3 3 0 0 1-3-3V13a3 3 0 0 1 3-3z" stroke={c} strokeWidth="2.6" strokeLinejoin="round" />
          <path d="M24 27s-7-4.2-7-9a4 4 0 0 1 7-2.4A4 4 0 0 1 31 18c0 4.8-7 9-7 9z" fill={c} />
        </Svg>
      );
    case "digital":
      return (
        <Svg>
          <rect x="5" y="8" width="38" height="30" rx="4" fill={c} opacity=".16" />
          <rect x="5" y="8" width="38" height="30" rx="4" stroke={c} strokeWidth="2.6" />
          <path d="M5 16h38" stroke={c} strokeWidth="2.6" />
          <circle cx="10.5" cy="12" r="1.2" fill={c} />
          <circle cx="15" cy="12" r="1.2" fill={c} />
          <path d="M11 32l7-7 5 4 9-10" stroke={c} strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
          <path d="M18 43h12" stroke={c} strokeWidth="2.6" strokeLinecap="round" />
        </Svg>
      );
    case "dashboard":
      // Dashboard dùng đúng bảng màu thương hiệu (tím + ngọc), không theo vertical nào.
      return (
        <Svg>
          <rect x="6" y="6" width="16" height="22" rx="4" fill="#6d5efc" />
          <rect x="26" y="6" width="16" height="12" rx="4" fill="#19c3b1" />
          <rect x="26" y="22" width="16" height="20" rx="4" fill="#6d5efc" opacity=".35" />
          <rect x="6" y="32" width="16" height="10" rx="4" fill="#19c3b1" opacity=".5" />
        </Svg>
      );
    case "ai":
      return (
        <Svg>
          <path d="M22 6l3.6 10.4L36 20l-10.4 3.6L22 34l-3.6-10.4L8 20l10.4-3.6L22 6z" fill={c} />
          <path d="M37 28l1.8 5.2L44 35l-5.2 1.8L37 42l-1.8-5.2L30 35l5.2-1.8L37 28z" fill={c} opacity=".5" />
        </Svg>
      );
  }
}
