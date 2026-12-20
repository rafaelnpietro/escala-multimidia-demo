"use client";

import { ActionButton } from "../action-button";
import { useRouter } from "next/navigation";
import { useState, useTransition, type FormEvent, type ReactNode } from "react";
import type { VolunteerDraft, VolunteerFields } from "@/lib/volunteer-edit";
import { saveVolunteers } from "./actions";

function changed(before: VolunteerDraft, after: VolunteerFields) {
  return before.name !== after.name || before.email !== after.email || before.consent !== after.consent ||
    before.active !== after.active || before.sections.join() !== after.sections.join() ||
    before.unavailable.join() !== after.unavailable.join();
}

export function VolunteerEditor({ volunteers, editor, children }: {
  volunteers: VolunteerDraft[]; editor: ReactNode; children: ReactNode;
}) {
  const router = useRouter();
  const [draft, setDraft] = useState<{ volunteers: VolunteerDraft[]; editor: ReactNode } | null>(null);
  const [feedback, setFeedback] = useState<{ error?: string; message?: string }>({});
  const [pending, startTransition] = useTransition();

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!draft) return;
    const data = new FormData(event.currentTarget);
    const edits = draft.volunteers.flatMap(before => {
      const key = before.id + "/";
      const after: VolunteerFields = {
        name: String(data.get(key + "name") ?? "").trim(),
        email: String(data.get(key + "email") ?? "").trim().toLowerCase(),
        consent: data.has(key + "consent"),
        active: data.has(key + "active"),
        sections: (data.getAll(key + "sections") as VolunteerFields["sections"]).sort(),
        unavailable: (data.getAll(key + "unavailable") as string[]).sort(),
      };
      return changed(before, after) ? [{ id: before.id, version: before.version, ...after }] : [];
    });
    if (!edits.length) {
      setDraft(null);
      setFeedback({ message: "Nenhuma alteração para salvar." });
      return;
    }
    setFeedback({});
    startTransition(async () => {
      try {
        const result = await saveVolunteers(edits);
        setFeedback(result);
        if (result.message) {
          setDraft(null);
          router.refresh();
        }
      } catch {
        setFeedback({ error: "Não foi possível salvar. Tente novamente." });
      }
    });
  }

  return <>
    {feedback.message && <p role="status" className="notice">{feedback.message}</p>}
    {!draft ? <>
      {!!volunteers.length && <button className="secondary" type="button" onClick={() => {
        setFeedback({});
        setDraft({ volunteers, editor });
      }}>Editar voluntários</button>}
      {children}
    </> : <form onSubmit={save}>
      <div className="sticky top-0 z-10 editor-toolbar">
        <div className="actions">
          <ActionButton pending={pending} pendingLabel="Salvando…">Salvar alterações</ActionButton>
          <button className="secondary" type="button" disabled={pending} onClick={() => {
            setDraft(null);
            setFeedback({});
          }}>Descartar alterações</button>
        </div>
        {feedback.error && <p role="alert" className="error">{feedback.error}</p>}
        <p>Abra os cadastros que deseja editar e salve todas as alterações de uma vez.</p>
      </div>
      <fieldset disabled={pending}>{draft.editor}</fieldset>
    </form>}
  </>;
}
