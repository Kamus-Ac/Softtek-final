"use server";

import { cookies } from "next/headers";
import { redirect, RedirectType } from "next/navigation";
import { routes } from "@/config/routes";
import { dataServices } from "@/lib/data-services";
import type { ReservationActionState } from "../types/reservation-action";
import { demoReceiptCookie, demoReceiptMaxAge, getDemoReceiptCodec } from "../utils/demo-receipt";
import { readReservationForm } from "../utils/reservation-validation";

export async function submitDemoReservation(
  restaurantSlug: string, _previous: ReservationActionState, form: FormData,
): Promise<ReservationActionState> {
  if (!(form instanceof FormData)) return { status: "invalid" };
  const request = readReservationForm(form);
  if (!request) return { status: "invalid" };

  try {
    const result = await dataServices.reservations.create({ ...request, restaurantSlug });
    if (result.status !== "confirmed") return { status: result.status };
    const { reservation, restaurantName, date, timeZone, option } = result;
    const token = getDemoReceiptCodec().issue({
      restaurantName, date, timeZone, partySize: reservation.partySize, startsAt: reservation.startsAt,
      localDate: option.localDate, label: option.label, reference: reservation.confirmationReference, status: "confirmed",
    }, Date.now());
    (await cookies()).set(demoReceiptCookie, token, {
      httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production",
      path: routes.bookingConfirmation, maxAge: demoReceiptMaxAge,
    });
  } catch {
    return { status: "error" };
  }
  redirect(routes.bookingConfirmation, RedirectType.replace);
}
