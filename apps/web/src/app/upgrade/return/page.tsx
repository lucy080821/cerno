import type { Metadata } from "next";
import { ReturnStatus } from "./ReturnStatus";

export const metadata: Metadata = { title: "Xác nhận thanh toán", robots: { index: false, follow: false } };

export default async function UpgradeReturnPage({ searchParams }: { searchParams: Promise<{ order?: string }> }) {
  const { order = "" } = await searchParams;
  return <ReturnStatus order={order} />;
}
