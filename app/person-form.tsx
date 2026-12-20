import { ParticipationFields } from "./participation-fields";
import { ActionButton } from "./action-button";
import { NewPasswordFields } from "./new-password-fields";
import { db } from "@/lib/db";
import { formatDate, localDate, sundays, type Section } from "@/lib/calendar";
import { readAreas, type Area } from "@/lib/sections";
import { throughYear } from "@/lib/schedule-db";

export function Dates({ dates, selected, name = "unavailable" }: { dates: string[]; selected: string[]; name?: string }) {
  const months = [...new Set(dates.map(date => date.slice(0, 7)))];
  return <fieldset><legend>Domingos em que você não pode participar</legend>
    {months.map(month => <details key={month} open={month === months[0] || selected.some(date => date.startsWith(month))}>
      <summary className="capitalize">{new Intl.DateTimeFormat("pt-BR", { month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(month + "-01T00:00:00Z"))}</summary>
      <div className="dates">{dates.filter(date => date.startsWith(month)).map(date => <label key={date}>
        <input name={name} type="checkbox" value={date} defaultChecked={selected.includes(date)} />{formatDate(date)}
      </label>)}</div>
    </details>)}
  </fieldset>;
}
export function Sections({ areas, selected, name = "sections" }: { areas: Area[]; selected: Section[]; name?: string }) {
  return <fieldset><legend>Áreas em que serve</legend><div className="choice-row">
    {areas.map(area => <label key={area.key} className="choice"><input name={name} type="checkbox" value={area.key} defaultChecked={selected.includes(area.key)} />{area.label}</label>)}
  </div></fieldset>;
}
export async function PersonForm({ action, name, email, sections = [], unavailable = [], consent = false, registration = false, version }: {
  action: (form: FormData) => Promise<void>; name?: string; email?: string;
  sections?: Section[]; unavailable?: string[]; consent?: boolean; registration?: boolean; version?: string;
}) {
  const today = localDate();
  const [end, areas] = await Promise.all([throughYear(db, today), readAreas(db)]);
  const dates = sundays(today, end + "-12-31");
  return <form action={action}>
    {version && <input type="hidden" name="version" value={version} />}
    <div hidden><input name="website" tabIndex={-1} autoComplete="off" /></div>
    <label className="field">Nome<input name="name" required minLength={2} maxLength={100} defaultValue={name} autoComplete="name" /></label>
    {email ? <p>E-mail <strong>{email}</strong></p> : <label className="field">E-mail<input name="email" type="email" required maxLength={254} autoComplete="email" /></label>}
    {registration && <NewPasswordFields />}
    <ParticipationFields registration={registration} sections={sections} areas={areas.map(({ key, label }) => ({ key, label }))}>
      <Dates dates={dates} selected={unavailable} />
    </ParticipationFields>
    <label className="block my-4"><input type="checkbox" name="consent" required defaultChecked={consent} />Autorizo o uso do meu e-mail para acessar meu cadastro e receber avisos se eu participar da escala.</label>
    <ActionButton pendingLabel={registration ? "Enviando cadastro…" : "Salvando disponibilidade…"}>{registration ? "Enviar cadastro" : "Salvar disponibilidade"}</ActionButton>
  </form>;
}
