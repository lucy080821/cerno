import Link from "next/link";
import { Card } from "./Shared";
import styles from "./profit.module.css";

/** Khung thay cho một tính năng của gói Trả phí khi workspace đang ở gói Miễn phí: nói rõ là gì, không che số liệu đang dùng được. */
export function PlanLock({ title, text }: { title: string; text: string }) {
  return (
    <Card title={title} aside="gói Trả phí">
      <p className={styles.small}>
        {text} <Link href="/upgrade">Xem gói trả phí</Link>
      </p>
    </Card>
  );
}
