import { conflictingSundaysByMonth } from "@/lib/availability-conflicts";
import { dateKey, formatDate, localDate, monthTitle } from "@/lib/calendar";
import { labelOf, readAreaLabels } from "@/lib/sections";
import { db } from "@/lib/db";
import { readSchedule, scheduleMonths, settingsFor } from "@/lib/schedule-db";
import { ScheduleStatus } from "./schedule-status";
import { DayMark } from "../day-mark";
import { Share } from "./share";

export async function ScheduleView({ personId }: { personId?: string }) {
  const today = localDate();
  const [services, settings, labels, conflicts] = await Promise.all([
    readSchedule(db, today), settingsFor(db), readAreaLabels(db), personId ? null : conflictingSundaysByMonth(db, today),
  ]);
  const rows = services.filter(service => !personId || (dateKey(service.date) >= today && service.assignments.some(item => item.personId === personId)));
  const months = scheduleMonths(rows);
  const next = rows.find(service => dateKey(service.date) >= today && !service.cancelled);
  // Colunas: áreas com vagas, mais áreas antigas que ainda aparecem no período exibido.
  const used = new Set(rows.flatMap(service => service.assignments.map(item => item.section)));
  const columns = [...Object.keys(settings).filter(key => settings[key] > 0 || used.has(key)),
    ...[...used].filter(key => !(key in settings)).sort()];
  const title = personId ? "Minha escala de multimídia" : "Escala da Multimídia";
  const cell = (service: typeof rows[number], section: string) => {
    const names = service.assignments.filter(a => a.section === section && (!personId || a.personId === personId)).map(a => a.person.name);
    if (!personId && dateKey(service.date) >= today) {
      for (let i = names.length; i < (settings[section] ?? 0); i++) names.push("Sem responsável");
    }
    return names.join(", ") || "—";
  };
  if (!rows.length) return <p className="notice">{personId ? "Você ainda não está escalado para os próximos domingos." : "A escala ainda não foi gerada."}</p>;
  const lines = rows.map(service => formatDate(dateKey(service.date)) + " · " + (service.cancelled ? "Culto cancelado" :
    columns.map(section => [labelOf(labels, section), cell(service, section)]).filter(([, names]) => names !== "—")
      .map(([section, names]) => section + ": " + names).join(" · ")) + (service.note ? " · " + service.note : ""));
  return <><Share title={title} lines={lines} />
    {months.map(month => <section key={month} id={"mes-" + month} className="card schedule-panel scroll-mt-4">
      <div className="schedule-panel-heading">
        <h2>{monthTitle(month)}</h2>
        {conflicts && <ScheduleStatus affectedSundays={conflicts.get(month) ?? 0} />}
      </div>
      <div className="table-wrap"><table><thead><tr><th scope="col">Data</th>{columns.map(section => <th scope="col" key={section}>{labelOf(labels, section)}</th>)}</tr></thead>
        <tbody>{rows.filter(service => dateKey(service.date).startsWith(month)).map(service => <tr key={dateKey(service.date)}
          className={service === next ? "is-next" : dateKey(service.date) < today ? "is-past" : undefined}>
          <th scope="row" className="whitespace-nowrap"><DayMark date={dateKey(service.date)} />
            {service === next && <small>Próximo domingo</small>}{service.note && <small className="whitespace-normal">{service.note}</small>}</th>
          {service.cancelled ? <td colSpan={columns.length} className="cancelled">Culto cancelado</td> : columns.map(section => <td key={section} data-area={labelOf(labels, section)} className={cell(service, section).includes("Sem responsável") ? "vacant" : undefined}>{cell(service, section)}</td>)}
        </tr>)}</tbody></table></div>
    </section>)}
  </>;
}
