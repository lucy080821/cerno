"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { MOBILE_QUERY, useShell } from "@/lib/shell/store";
import { TOUR, placeTour, type Box } from "@/lib/shell/tour";
import styles from "./tour.module.css";

const PAD = 6;

/** Mở bằng `?tour=1`; bỏ tham số ngay để tải lại trang không hiện lại. */
export function QuickTour() {
  const router = useRouter();
  const pathname = usePathname();
  const asked = useSearchParams().get("tour") === "1";
  const [on, setOn] = useState(false);
  useEffect(() => {
    if (!asked) return;
    setOn(true);
    router.replace(pathname, { scroll: false });
  }, [asked, pathname, router]);
  return on ? <Tour onEnd={() => setOn(false)} /> : null;
}

interface View {
  W: number;
  H: number;
  cardH: number;
  box: Box | null;
}

/** Từng nút sáng lên theo thứ tự, xung quanh tối đi. `<dialog>` lo giữ bàn phím bên trong và phím Esc. */
function Tour({ onEnd }: { onEnd: () => void }) {
  const [i, setI] = useState(0);
  const [view, setView] = useState<View | null>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const card = useRef<HTMLDivElement>(null);
  const step = TOUR[i]!;
  // Chỉ đổi tạm thanh bên và khung chat (không ghi localStorage), xong thì trả lại như cũ. Phải nhớ TRƯỚC khi bước đầu đổi chúng.
  const [before] = useState(() => {
    const { side, rail, chat } = useShell.getState();
    return { side, rail, chat };
  });

  useEffect(() => {
    dialog.current!.showModal();
    return () => useShell.setState(before);
  }, [before]);

  useLayoutEffect(() => {
    const mobile = window.matchMedia(MOBILE_QUERY).matches;
    useShell.setState({ side: step.side || !mobile ? "open" : "closed", rail: false, chat: false });
    document.querySelector(step.target)?.scrollIntoView({ block: "nearest" });
    const measure = () => {
      const d = dialog.current!;
      // Trang có `zoom` (globals.css): đổi toạ độ màn hình về toạ độ bên trong khung này.
      const at = d.getBoundingClientRect();
      const scale = at.width / d.offsetWidth || 1;
      const r = document.querySelector(step.target)?.getBoundingClientRect();
      const box = r?.width ? { x: (r.x - at.x) / scale - PAD, y: (r.y - at.y) / scale - PAD, w: r.width / scale + PAD * 2, h: r.height / scale + PAD * 2 } : null;
      const next = { W: d.offsetWidth, H: d.offsetHeight, cardH: card.current!.offsetHeight, box };
      setView((cur) => (JSON.stringify(cur) === JSON.stringify(next) ? cur : next));
    };
    measure();
    // Nút còn dịch chỗ khi trang đang tải hoặc ngăn kéo đang trượt ra.
    const t = setInterval(measure, 100);
    return () => clearInterval(t);
  }, [step]);

  const cardW = view ? Math.min(340, view.W - 32) : 340;
  const box = view?.box;
  const place = view && box ? placeTour(box, view.W, view.H, { w: cardW, h: view.cardH }) : null;
  const last = i === TOUR.length - 1;
  return (
    <dialog ref={dialog} className={styles.tour} onClose={onEnd} aria-labelledby="tour-title" aria-describedby="tour-body">
      <svg className={styles.shade} aria-hidden>
        <defs>
          <mask id="tour-hole">
            <rect width="100%" height="100%" fill="white" />
            {box && <rect x={box.x} y={box.y} width={box.w} height={box.h} rx="12" fill="black" />}
          </mask>
          <marker id="tour-arrow" viewBox="0 0 12 12" refX="9" refY="6" markerWidth="7" markerHeight="7" orient="auto">
            <path d="M2 1.5 9.5 6 2 10.5" />
          </marker>
        </defs>
        <rect width="100%" height="100%" className={styles.dark} mask="url(#tour-hole)" />
        {box && <rect x={box.x} y={box.y} width={box.w} height={box.h} rx="12" className={styles.ring} />}
        {place && <path d={place.path} className={styles.line} markerEnd="url(#tour-arrow)" />}
      </svg>
      <div ref={card} className={styles.card} style={{ width: cardW, left: place?.x ?? ((view?.W ?? 0) - cardW) / 2, top: place?.y ?? ((view?.H ?? 0) - (view?.cardH ?? 0)) / 2 }}>
        <div aria-live="polite">
          <span className={styles.count} data-i18n-skip>{`${i + 1} / ${TOUR.length}`}</span>
          <h2 id="tour-title">{step.title}</h2>
          <p id="tour-body">{step.body}</p>
        </div>
        <div className={styles.actions}>
          <button type="button" className={styles.next} onClick={() => (last ? dialog.current!.close() : setI(i + 1))}>{last ? "Xong" : "Tiếp"}</button>
          {i > 0 && <button type="button" className={styles.back} onClick={() => setI(i - 1)}>Quay lại</button>}
          {!last && <button type="button" className={styles.skip} onClick={() => dialog.current!.close()}>Bỏ qua</button>}
        </div>
      </div>
    </dialog>
  );
}
