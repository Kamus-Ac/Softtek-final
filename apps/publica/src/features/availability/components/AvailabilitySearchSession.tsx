"use client";

import { useState, type ReactNode } from "react";
import type { AvailabilityFields } from "../utils/availability-params";

export function AvailabilitySearchSession({ fields, form, children }: {
  fields: AvailabilityFields;
  form: ReactNode;
  children: ReactNode;
}) {
  const [edited, setEdited] = useState(false);
  return (
    <div className="space-y-6" onChange={({ target }) => {
      if (!(target instanceof HTMLInputElement) || !target.form || !["date", "partySize"].includes(target.name)) return;
      const values = new FormData(target.form);
      setEdited(values.get("date") !== fields.date || values.get("partySize") !== fields.partySize);
    }}>
      {form}
      {edited ? <p role="status">Consulta la disponibilidad con los criterios nuevos.</p> : children}
    </div>
  );
}
