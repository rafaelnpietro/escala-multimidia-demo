"use client";

import { useState, type ReactNode } from "react";
import { ActionButton } from "../action-button";
import { deleteNotice } from "./actions";

export function NoticeControls({ date, noticeId, children }: { date: string; noticeId: string; children: ReactNode }) {
  const [panel, setPanel] = useState<"edit" | "delete" | null>(null);
  return <>
    <div className="actions">
      <button type="button" className="secondary" aria-expanded={panel === "edit"}
        onClick={() => setPanel(panel === "edit" ? null : "edit")}>Editar aviso</button>
      <button type="button" className="danger" aria-expanded={panel === "delete"}
        onClick={() => setPanel(panel === "delete" ? null : "delete")}>Excluir aviso</button>
    </div>
    {panel === "edit" && children}
    {panel === "delete" && <form action={deleteNotice}>
      <input type="hidden" name="date" value={date} />
      <input type="hidden" name="noticeId" value={noticeId} />
      <p>Excluir este aviso e seus anexos?</p>
      <div className="actions">
        <ActionButton pendingLabel="Excluindo…" className="danger">Confirmar exclusão</ActionButton>
        <button type="button" className="secondary" onClick={() => setPanel(null)}>Cancelar</button>
      </div>
    </form>}
  </>;
}
