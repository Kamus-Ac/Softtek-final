import type { Metadata } from "next";
import { cookies } from "next/headers";
import { cache } from "react";
import { BookingConfirmationScreen } from "@/features/reservations/components/BookingConfirmationScreen";
import { demoReceiptCookie, getDemoReceiptCodec } from "@/features/reservations/utils/demo-receipt";

export const metadata: Metadata = { title: "Confirmación de reserva", robots: { index: false, follow: true } };
const getRequestTime = cache(() => Date.now());

export default async function BookingConfirmationPage() {
  const value = (await cookies()).get(demoReceiptCookie)?.value;
  const result = getDemoReceiptCodec().read(value, getRequestTime());
  return <BookingConfirmationScreen result={result} />;
}
