"use client";

import type { ReactNode } from "react";

export function ServiceDatePicker({ date, children }: { date: string; children: ReactNode }) {
  return <form action="/conteudo-do-culto" method="get" className="worship-date-form">
    <label className="field">Escolher data
      <select name="culto" defaultValue={date} onChange={event => event.currentTarget.form?.requestSubmit()}>
        {children}
      </select>
    </label>
    <noscript><button type="submit" className="secondary">Ver culto</button></noscript>
  </form>;
}
