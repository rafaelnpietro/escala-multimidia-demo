"use client";

import { ActionButton } from "../action-button";
import { useRouter } from "next/navigation";
import { useState, useTransition, type FormEvent, type ReactNode } from "react";
import { formatDate, type Section } from "@/lib/calendar";
import { slotKey, type Assignment } from "@/lib/schedule";
import { saveServices } from "./actions";

type EditableSlot = {
  section: Section;
  slot: number;
  label: string;
  assigned: Pick<Assignment, "personId" | "pinned" | "source"> | null;
  assignedName?: string;
  candidates: { id: string; name: string }[];
};

export type EditableService = {
  date: string;
  note: string;
  cancelled: boolean;
  locked: boolean;
  slots: EditableSlot[];
};

export function ServiceEditor({ services, children }: { services: EditableService[]; children: ReactNode }) {
  const router = useRouter();
  const [editing, setEditing] = useState(false);
  const [cancellations, setCancellations] = useState<Record<string, boolean>>({});
  const [feedback, setFeedback] = useState<{ error?: string; message?: string }>({});
  const [pending, startTransition] = useTransition();

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const edits = services.flatMap(service => {
      const { date } = service;
      const note = String(data.get(date + "/note") ?? "").trim();
      const cancelled = cancellations[date] ?? service.cancelled;
      const assignments = service.slots.flatMap(({ section, slot, assigned }) => {
        const key = slotKey({ date, section, slot });
        const personId = data.get(key + "/person");
        const pinned = data.has(key + "/pinned");
        if (typeof personId !== "string" || !personId || (personId === assigned?.personId && pinned === assigned.pinned)) return [];
        return [{ section, slot, before: assigned, personId, pinned }];
      });
      if (note === service.note && cancelled === service.cancelled && !assignments.length) return [];
      return [{
        date, assignments,
        note: note === service.note ? undefined : { before: service.note, after: note },
        cancelled: cancelled === service.cancelled ? undefined : { before: service.cancelled, after: cancelled },
      }];
    });

    if (!edits.length) {
      setEditing(false);
      setFeedback({ message: "Nenhuma alteração para salvar." });
      return;
    }
    setFeedback({});
    startTransition(async () => {
      try {
        const result = await saveServices(edits);
        setFeedback(result);
        if (result.message) {
          setEditing(false);
          router.refresh();
        }
      } catch {
        setFeedback({ error: "Não foi possível salvar. Tente novamente." });
      }
    });
  }

  return <>
    {feedback.message && <p role="status" className="notice">{feedback.message}</p>}
    {!editing ? <>
      {!!services.length && <button className="secondary" type="button" onClick={() => {
        setCancellations({});
        setFeedback({});
        setEditing(true);
      }}>Editar cultos</button>}
      {children}
    </> : <form onSubmit={save}>
      <div className="sticky top-0 z-10 editor-toolbar">
        <div className="actions">
          <ActionButton pending={pending} pendingLabel="Enviando…">Enviar para aprovação</ActionButton>
          <button className="secondary" type="button" disabled={pending} onClick={() => {
            setEditing(false);
            setFeedback({});
          }}>Descartar alterações</button>
        </div>
        {feedback.error && <p role="alert" className="error">{feedback.error}</p>}
        <p>Edite os cultos e envie as mudanças em uma única proposta.</p>
      </div>
      <fieldset disabled={pending}>
        {services.map(service => {
          const { date } = service;
          const cancelled = cancellations[date] ?? service.cancelled;
          return <details key={date}>
            <summary>{formatDate(date)}{cancelled ? " · Cancelado" : service.locked ? " · Travado" : ""}</summary>
            <div className="actions">
              <label className="field">Observação pública<input name={date + "/note"} maxLength={220} defaultValue={service.note} /></label>
              <label><input type="checkbox" checked={cancelled} onChange={event => {
                const checked = event.currentTarget.checked;
                setCancellations(previous => ({ ...previous, [date]: checked }));
              }} />Cancelar culto</label>
            </div>
            <fieldset disabled={cancelled} hidden={cancelled}>
              {service.locked && <p className="hint">O lembrete deste domingo já saiu. Uma troca aqui avisa por e-mail quem sai e quem entra, depois que você aprovar a proposta.</p>}
              {service.slots.map(({ section, slot, label, assigned, assignedName, candidates }) => {
                const key = slotKey({ date, section, slot });
                return <div key={key} className="actions admin-divider py-2">
                  <label htmlFor={key}>{label}</label>
                  <select id={key} name={key + "/person"} disabled={!candidates.length} defaultValue={assigned?.personId ?? ""}>
                    <option value="" disabled>{assigned ? "Selecione uma pessoa" : "Sem responsável"}</option>
                    {assigned && !candidates.some(person => person.id === assigned.personId) &&
                      <option value={assigned.personId}>{assignedName} · Indisponível</option>}
                    {candidates.map(person => <option key={person.id} value={person.id}>{person.name}</option>)}
                  </select>
                  <label><input type="checkbox" name={key + "/pinned"} disabled={!candidates.length} defaultChecked={assigned?.pinned} />Fixar</label>
                </div>;
              })}
            </fieldset>
          </details>;
        })}
      </fieldset>
    </form>}
  </>;
}
