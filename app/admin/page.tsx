import { ActionButton } from "../action-button";
import Link from "next/link";
import { randomUUID } from "node:crypto";
import { availabilityConflicts } from "@/lib/availability-conflicts";
import { volunteerDraft } from "@/lib/volunteer-edit";
import { adminSession } from "@/lib/auth";
import { dateKey, dbDate, formatDate, localDate, sundays, TIME_ZONE } from "@/lib/calendar";
import { labelOf, MAX_AREAS, readAreaLabels, readAreas } from "@/lib/sections";
import { db } from "@/lib/db";
import type { ProposalPlan } from "@/lib/recalculate";
import { eligible, serviceSlots } from "@/lib/schedule";
import { readSchedule, settingsFor, throughYear } from "@/lib/schedule-db";
import { Feedback } from "../feedback";
import { Dates, Sections } from "../person-form";
import { approveVolunteer, archiveArea, createArea, decideScheduleProposal, deleteVolunteer, extendYear, login, logout, moveArea, regenerate, renameArea, resendWeekly, restoreArea, saveSettings } from "./actions";
import { VolunteerEditor } from "./volunteer-editor";
import { ServiceEditor, type EditableService } from "./service-editor";

export default async function Admin({ searchParams }: { searchParams: Promise<{ message?: string; error?: string }> }) {
  const [admin, feedback] = await Promise.all([adminSession(), searchParams]);
  if (!admin) return <section className="card auth-panel"><h1>Administração</h1><Feedback {...feedback} />
    <form action={login}>
      <label className="field">E-mail<input name="email" type="email" autoComplete="username" required /></label>
      <label className="field">Senha<input name="password" type="password" autoComplete="current-password" required /></label><ActionButton pendingLabel="Entrando…">Entrar</ActionButton>
    </form></section>;

  const today = localDate(), cutoff = dbDate(today);
  const [volunteersAndRequests, services, settings, year, changes, mail, conflicts, proposals, areas, archivedAreas, labels] = await Promise.all([
    db.person.findMany({ where: { NOT: { name: "Voluntário removido", active: false, email: null } }, orderBy: { name: "asc" }, include: { sections: true, unavailable: true } }),
    readSchedule(db), settingsFor(db), throughYear(db, today),
    db.scheduleChange.findMany({ orderBy: { createdAt: "desc" }, take: 30 }),
    db.notificationLog.findMany({ orderBy: { createdAt: "desc" }, take: 40 }),
    availabilityConflicts(db, today),
    db.scheduleProposal.findMany({ where: { reviewedAt: null }, orderBy: { createdAt: "desc" } }),
    readAreas(db), readAreas(db, { archived: true }), readAreaLabels(db),
  ]);
  const area = (key: string) => labelOf(labels, key);
  const people = volunteersAndRequests.filter(person => !person.pendingApproval);
  const pending = volunteersAndRequests.filter(person => person.pendingApproval);
  const drafts = people.map(person => volunteerDraft(person, today));
  const dates = sundays(today, year + "-12-31");
  const future = services.filter(service => service.date >= cutoff);
  const volunteers = people.map(person => ({
    id: person.id, name: person.name, active: person.active,
    sections: person.sections.map(row => row.section), unavailable: person.unavailable.map(row => dateKey(row.date)),
  }));
  const editableServices: EditableService[] = future.map(service => {
    const date = dateKey(service.date);
    return {
      date, note: service.note, cancelled: service.cancelled, locked: service.locked,
      slots: serviceSlots(date, settings).map(position => {
        const { section, slot } = position;
        const assigned = service.assignments.find(item => item.section === section && item.slot === slot);
        return {
          section, slot,
          label: area(section) + (settings[section] > 1 ? " " + slot : ""),
          assigned: assigned ? { personId: assigned.personId, pinned: assigned.pinned, source: assigned.source } : null,
          assignedName: assigned?.person.name,
          candidates: volunteers.filter(person => eligible(person, position)).map(({ id, name }) => ({ id, name })),
        };
      }),
    };
  });
  const assignments = services.flatMap(service => service.assignments);
  const names = Object.fromEntries(people.map(person => [person.id, person.name]));
  const time = (date: Date) => new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short", timeZone: TIME_ZONE }).format(date);
  return <><div className="actions page-intro justify-between"><h1>Painel da escala</h1><form action={logout}><ActionButton className="secondary" pendingLabel="Saindo…">Sair</ActionButton></form></div>
    <Feedback {...feedback} />
  <div className="admin-layout">
    <nav className="admin-nav" aria-label="Seções do painel"><a href="#aprovacoes">Aprovações{proposals.length > 0 && ` (${proposals.length})`}</a><a href="#areas">Áreas da equipe</a><a href="#cultos">Cultos e escala</a><Link href="/admin/conteudo-do-culto">Conteúdo do culto</Link><a href="#pessoas">Voluntários{pending.length > 0 && ` (${pending.length} pendentes)`}</a><a href="#frequencia">Frequência</a><a href="#historico">Histórico e e-mails</a></nav>
    <div className="admin-content">
    <section className="card admin-panel" id="aprovacoes"><h2>Aprovações da escala</h2>
      {!proposals.length && <p>Nenhuma mudança aguardando aprovação.</p>}
      {proposals.map(proposal => {
        const plan = proposal.plan as unknown as ProposalPlan;
        const assignmentText = (assignment: ProposalPlan["diff"]["slots"][number]["before"]) => assignment
          ? (names[assignment.personId] ?? "Voluntário removido") + (assignment.pinned ? " (fixo)" : "")
          : "Sem responsável";
        const newDates = plan.services.filter(item => !services.some(service => dateKey(service.date) === item.date));
        return <details key={proposal.id} id={"proposta-" + proposal.id} open>
          <summary>{proposal.cause} · {time(proposal.createdAt)}</summary>
          {plan.throughYear !== null && <p>Calendário até o fim de {plan.throughYear}.</p>}
          {plan.settings && <p>Vagas por domingo: {Object.keys(plan.settings).filter(section => (settings[section] ?? 0) !== plan.settings![section])
            .map(section => `${area(section)} de ${settings[section] ?? 0} para ${plan.settings![section]}`).join("; ")}.</p>}
          {!!newDates.length && <p>Novos cultos · {newDates.map(item => formatDate(item.date)).join(", ")}</p>}
          {(plan.diff.slots.length > 0 || plan.diff.services.length > 0) && <div className="table-wrap">
            <table><thead><tr><th>Data e item</th><th>Antes</th><th>Proposta</th></tr></thead><tbody>
              {plan.diff.slots.map(({ slot, before, after }) => <tr key={`${slot.date}/${slot.section}/${slot.slot}`}>
                <th scope="row">{formatDate(slot.date)}, {area(slot.section)}, vaga {slot.slot}</th>
                <td>{assignmentText(before)}</td><td>{assignmentText(after)}</td>
              </tr>)}
              {plan.diff.services.map(({ date, before, after }) => <tr key={date}>
                <th scope="row">{formatDate(date)} · Culto</th>
                <td>{before.cancelled ? "Cancelado" : "Confirmado"}{before.note && ` · ${before.note}`}</td>
                <td>{after.cancelled ? "Cancelado" : "Confirmado"}{after.note && ` · ${after.note}`}</td>
              </tr>)}
            </tbody></table>
          </div>}
          <form action={decideScheduleProposal} className="actions">
            <input type="hidden" name="id" value={proposal.id} />
            <ActionButton name="decision" value="approve" pendingLabel="Publicando…">Aprovar e publicar</ActionButton>
            <ActionButton className="secondary" name="decision" value="reject" pendingLabel="Rejeitando…">Rejeitar proposta</ActionButton>
          </form>
        </details>;
      })}
    </section>
    <section className="card admin-panel" id="configuracao"><h2>Configuração da escala</h2>
      {!!conflicts.length && <div className="notice" role="status">
        <h3 className="error">Conflitos de disponibilidade ({conflicts.length})</h3>
        <p>Estas pessoas continuam na escala publicada. Confira as propostas em Aprovações ou gere uma nova proposta.</p>
        <ul className="list-disc pl-5">{conflicts.map(item => <li key={item.date + "/" + item.personId}>
          {formatDate(item.date)}: {item.name} em {area(item.section)}
        </li>)}</ul>
      </div>}
      <div id="areas" className="area-manager">
        <h3>Áreas da equipe</h3>
        <p className="hint">Defina quais áreas existem na escala e quantas pessoas cada uma precisa por domingo. Mudanças de vagas viram uma proposta em Aprovações antes de valer.</p>
        <form action={saveSettings} id="slots-form" />
        <ul className="area-list">
          {areas.map((item, index) => <li key={item.key} className="area-row">
            <span className="area-name">{item.label}</span>
            <label className="area-slots">Vagas por domingo
              <input form="slots-form" type="number" name={"slots-" + item.key} min={0} max={10} required defaultValue={item.slots} />
            </label>
            <div className="area-tools">
              <form action={moveArea}><input type="hidden" name="area" value={item.key} /><input type="hidden" name="direction" value="up" />
                <button className="icon-button" disabled={index === 0} aria-label={`Subir ${item.label}`}>↑</button></form>
              <form action={moveArea}><input type="hidden" name="area" value={item.key} /><input type="hidden" name="direction" value="down" />
                <button className="icon-button" disabled={index === areas.length - 1} aria-label={`Descer ${item.label}`}>↓</button></form>
              <details className="area-more"><summary>Editar</summary>
                <form action={renameArea} className="inline-form"><input type="hidden" name="area" value={item.key} />
                  <label className="field">Nome<input name="label" required minLength={2} maxLength={40} defaultValue={item.label} /></label>
                  <ActionButton className="secondary" pendingLabel="Salvando…">Salvar nome</ActionButton></form>
                <form action={archiveArea} className="inline-form"><input type="hidden" name="area" value={item.key} />
                  <p className="hint">Para remover, deixe a área com 0 vagas e aprove a proposta. O histórico continua visível.</p>
                  <ActionButton className="danger" pendingLabel="Removendo…" disabled={item.slots > 0}>Remover área</ActionButton></form>
              </details>
            </div>
          </li>)}
        </ul>
        <div className="actions"><ActionButton form="slots-form" pendingLabel="Salvando…">Salvar vagas</ActionButton></div>
        {areas.length < MAX_AREAS && <form action={createArea} className="inline-form area-new">
          <label className="field">Nova área<input name="label" required minLength={2} maxLength={40} placeholder="Ex.: Câmera" /></label>
          <ActionButton className="secondary" pendingLabel="Adicionando…">Adicionar área</ActionButton>
        </form>}
        {!!archivedAreas.length && <div className="area-archived"><span>Áreas removidas:</span>
          {archivedAreas.map(item => <form key={item.key} action={restoreArea}><input type="hidden" name="area" value={item.key} />
            {item.label} <button className="link-button">Reativar</button></form>)}</div>}
      </div>
      <div className="actions"><form action={regenerate}><ActionButton className="secondary admin-recalculate" pendingLabel="Recalculando…">Gerar / recalcular escala</ActionButton></form>
        {today.slice(5, 7) >= "11" && year === Number(today.slice(0, 4)) && <form action={extendYear}><ActionButton pendingLabel="Estendendo…">Estender até {year + 1}</ActionButton></form>}
      </div>
    </section>
    <section className="card admin-panel" id="cultos"><h2>Cultos e escala</h2>
      <ServiceEditor services={editableServices}>
        {!future.length && <p>Use “Gerar / recalcular escala” para criar os domingos futuros.</p>}
        {future.map((service, index) => {
          const { date, slots } = editableServices[index];
          const vacancies = service.cancelled ? 0 : slots.filter(slot => !slot.assigned).length;
          return <details key={date} open={vacancies > 0}>
            <summary>{formatDate(date)}{service.cancelled ? " · Cancelado" : service.locked ? " · Travado" : ""}{vacancies > 0 && <span className="error"> · {vacancies} sem responsável</span>}</summary>
            {service.note && <p>{service.note}</p>}
            {service.locked && !service.cancelled && <form action={resendWeekly} className="actions">
              <input type="hidden" name="date" value={date} /><input type="hidden" name="requestId" value={randomUUID()} />
              <ActionButton className="secondary" pendingLabel="Reenviando…">Reenviar aviso</ActionButton>
            </form>}
            {!service.cancelled && slots.map(({ section, slot, label, assigned }) => {
              const person = service.assignments.find(item => item.section === section && item.slot === slot)?.person;
              return <div key={section + slot} className="actions admin-divider py-2">
                <strong>{label}</strong><span className={person ? "" : "error"}>{person?.name ?? "Sem responsável"}{assigned?.pinned && " · Fixo"}</span>
              </div>;
            })}
          </details>;
        })}
      </ServiceEditor>
    </section>
    <section className="card admin-panel" id="pessoas"><h2>Voluntários</h2>
      <h3>Cadastros pendentes ({pending.length})</h3>
      {!pending.length && <p>Nenhum cadastro aguardando aprovação.</p>}
      {pending.map(person => <details key={person.id}>
        <summary>{person.name} · {person.email}</summary>
        <p>Áreas solicitadas: {person.sections.map(({ section }) => area(section)).join(", ") || "Somente conteúdo do culto"}</p>
        <form action={approveVolunteer} className="actions">
          <input type="hidden" name="id" value={person.id} />
          <ActionButton pendingLabel="Aprovando…">Aprovar cadastro</ActionButton>
        </form>
        <details>
          <summary className="error">Excluir cadastro</summary>
          <form action={deleteVolunteer} className="actions">
            <input type="hidden" name="id" value={person.id} />
            <ActionButton className="danger" pendingLabel="Excluindo…">Confirmar exclusão</ActionButton>
          </form>
        </details>
      </details>)}
      <h3>Equipe cadastrada</h3>
      <VolunteerEditor volunteers={drafts} editor={drafts.map(person => {
        const key = person.id + "/";
        return <details key={person.id}>
          <summary>{person.name}{!person.active && " · Inativo"}</summary>
          <label className="field">Nome<input name={key + "name"} required minLength={2} maxLength={100} defaultValue={person.name} /></label>
          <label className="field">E-mail<input name={key + "email"} type="email" maxLength={254} defaultValue={person.email} /></label>
          <label><input type="checkbox" name={key + "consent"} defaultChecked={person.consent} />Autorização do voluntário para uso do e-mail</label>
          <Sections areas={areas} name={key + "sections"} selected={person.sections} />
          <Dates name={key + "unavailable"} dates={dates} selected={person.unavailable} />
          <label><input type="checkbox" name={key + "active"} defaultChecked={person.active} />Ativo</label>
        </details>;
      })}>
      {!people.length && <p>Nenhum voluntário cadastrado.</p>}
      {people.map(person => <details key={person.id}>
        <summary>{person.name}{!person.active && " · Inativo"}{!person.email && " · Sem e-mail"}</summary>
        <p>Áreas: {person.sections.map(({ section }) => area(section)).join(", ") || "Somente conteúdo do culto"}</p>
        <p>Domingos indisponíveis: {person.unavailable.filter(row => row.date >= cutoff)
          .map(row => dateKey(row.date)).sort().map(formatDate).join(", ") || "Nenhum"}</p>
        <details>
          <summary className="error">Excluir voluntário</summary>
          <p>O cadastro de {person.name} será excluído e o histórico ficará anonimizado. As mudanças na escala futura passam pela aprovação.</p>
          <form action={deleteVolunteer} className="actions">
            <input type="hidden" name="id" value={person.id} />
            <ActionButton className="danger" pendingLabel="Excluindo…">Confirmar exclusão</ActionButton>
          </form>
        </details>
      </details>)}
      </VolunteerEditor>
    </section>
    <section className="card admin-panel" id="frequencia"><h2>Controle de frequência</h2><div className="table-wrap">
      <table><thead><tr><th>Pessoa</th>{areas.map(item => <th key={item.key}>{item.label}</th>)}</tr></thead>
      <tbody>{people.map(person => <tr key={person.id}><th scope="row">{person.name}</th>
        {areas.map(({ key: section }) => {
          const counts = assignments.filter(a => a.personId === person.id && a.section === section);
          const past = counts.filter(a => a.serviceDate < cutoff).length;
          return <td key={section}><strong>{past}</strong> <span className="hint">feitas, {counts.length - past} próximas</span></td>;
        })}
      </tr>)}</tbody></table>
    </div></section>
    <section className="card admin-panel" id="historico"><h2>Histórico e e-mails</h2>
      <h3>Mudanças na escala</h3>{!changes.length && <p>Nenhuma mudança registrada.</p>}
      {changes.map(change => <details key={change.id}><summary>{time(change.createdAt)} · {change.cause}</summary>
        <pre className="overflow-auto text-xs">{JSON.stringify(change.diff, (_, value) => typeof value === "string" && Object.hasOwn(names, value) ? names[value] : value, 2)}</pre>
      </details>)}
      <h3>Log de e-mails</h3>{!mail.length && <p>Nenhum e-mail registrado.</p>}
      {mail.map(entry => <details key={entry.id}><summary>{time(entry.createdAt)} · {entry.type} · {entry.status} · {entry.recipient}</summary>
        {entry.error && <p className="error">{entry.error}</p>}
        {entry.status === "PREVIEW" && (entry.type !== "MAGIC_LINK" || process.env.NODE_ENV !== "production") && <pre className="whitespace-pre-wrap">{"text" in (entry.payload as object) ? (entry.payload as { text: string }).text : JSON.stringify(entry.payload, null, 2)}</pre>}
      </details>)}
    </section>
    </div>
  </div></>;
}
