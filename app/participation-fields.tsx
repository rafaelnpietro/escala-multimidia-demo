"use client";

import { useState, type ReactNode } from "react";
import type { Section } from "@/lib/calendar";

export function ParticipationFields({ registration, sections, areas, children }: {
  registration: boolean; sections: Section[]; areas: { key: string; label: string }[]; children: ReactNode;
}) {
  const [role, setRole] = useState(registration ? "" : sections.length ? "team" : "viewer");
  const [selected, setSelected] = useState(sections);
  return <>
    <fieldset>
      <legend>Como você participa?</legend>
      <div className="actions">
        <label><input type="radio" name="participation" value="team" required
          checked={role === "team"} onChange={() => setRole("team")} />Equipe de multimídia</label>
        <label><input type="radio" name="participation" value="viewer" required
          checked={role === "viewer"} onChange={() => setRole("viewer")} />Visualizador / Outros ministérios</label>
      </div>
    </fieldset>
    {role === "viewer" && <p><small>Após a aprovação, você pode consultar o conteúdo do culto. A administração pode liberar a edição do repertório ou dos avisos.</small></p>}
    <div hidden={role !== "team"}>
      <fieldset disabled={role !== "team"}>
        <legend>Áreas em que serve</legend>
        <div className="actions">
          {areas.map(({ key, label }, index) => <label key={key} className="choice">
            <input type="checkbox" name="sections" value={key} checked={selected.includes(key)}
              required={index === 0 && !selected.length}
              onChange={event => setSelected(event.target.checked ? [...selected, key] : selected.filter(s => s !== key))} />
            {label}
          </label>)}
        </div>
      </fieldset>
      <fieldset disabled={role !== "team"} className="contents">{children}</fieldset>
    </div>
  </>;
}
