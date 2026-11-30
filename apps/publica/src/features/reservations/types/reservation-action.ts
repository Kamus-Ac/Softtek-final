export type ReservationActionState = { status: "idle" | "invalid" | "unavailable" | "error" };
export type SubmitReservation = (previous: ReservationActionState, form: FormData) => Promise<ReservationActionState>;
