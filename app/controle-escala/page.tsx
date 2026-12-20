import { connection } from "next/server";
import Link from "next/link";
import { dateKey, formatMonth, localDate } from "@/lib/calendar";
import { db } from "@/lib/db";
import { readSchedule, scheduleMonths } from "@/lib/schedule-db";

export default async function ScheduleControl({ searchParams }: { searchParams: Promise<{ de?: string; ate?: string; ano?: string; mes?: string }> }) {
  await connection();
  const today = localDate();
  const [params, services] = await Promise.all([searchParams, readSchedule(db, today)]);
  const months = scheduleMonths(services);
  const currentMonth = today.slice(0, 7);
  const defaultMonth = months.find(item => item === params.mes) ?? months.find(item => item >= currentMonth) ?? months.at(-1);
  if (!defaultMonth) return <>
    <h1 className="page-intro">Controle de escala</h1><p className="notice">A escala ainda não foi gerada.</p>
  </>;

  const years = [...new Set(months.map(month => month.slice(0, 4)))];
  const yearMonths = months.filter(month => month.slice(0, 4) === params.ano);
  const from = yearMonths[0] ?? months.find(month => month === params.de) ?? defaultMonth;
  const to = yearMonths.at(-1) ?? months.find(month => month === params.ate) ?? from;
  const [start, end] = [from, to].sort();
  const selectedMonths = months.filter(month => month >= start && month <= end);
  const multipleMonths = selectedMonths.length > 1;
  const people = new Map<string, { name: string; counts: Map<string, number> }>();
  for (const service of services) {
    if (service.cancelled) continue;
    const assigned = new Map(service.assignments.map(({ person }) => [person.id, person.name]));
    const month = dateKey(service.date).slice(0, 7);
    for (const [id, name] of assigned) {
      const row = people.get(id) ?? { name, counts: new Map<string, number>() };
      row.counts.set(month, (row.counts.get(month) ?? 0) + 1);
      people.set(id, row);
    }
  }
  const rows = [...people].sort(([, first], [, second]) => first.name.localeCompare(second.name, "pt-BR"));

  return <>
    <div className="page-intro"><h1>Controle de escala</h1><p>Quantidade de cultos por pessoa na escala publicada.</p></div>
    <section className="card">
      <form action="/controle-escala" method="get" className="actions no-print" key={start + "/" + end}>
        <label htmlFor="de">De</label>
        <select id="de" name="de" defaultValue={start}>
          {months.map(month => <option value={month} key={month}>{formatMonth(month)}</option>)}
        </select>
        <label htmlFor="ate">Até</label>
        <select id="ate" name="ate" defaultValue={end}>
          {months.map(month => <option value={month} key={month}>{formatMonth(month)}</option>)}
        </select>
        <button type="submit" className="secondary">Aplicar período</button>
      </form>
      <nav className="actions no-print" aria-label="Períodos anuais">
        {years.map(year => <Link href={"/controle-escala?ano=" + year} className="button secondary" key={year}>Ano inteiro de {year}</Link>)}
      </nav>
      <h2>{yearMonths.length ? "Escala de " + params.ano : multipleMonths ? "De " + formatMonth(start) + " a " + formatMonth(end) :
        "Escala de " + formatMonth(start)}</h2>
      {rows.length ? <div className="table-wrap"><table>
        <thead><tr><th scope="col">Nome</th>
          {multipleMonths && selectedMonths.map(month => <th scope="col" key={month} className="whitespace-nowrap">
            {month.slice(5)}/{month.slice(0, 4)}
          </th>)}
          <th scope="col">{multipleMonths ? "Total" : "Cultos na escala"}</th>
        </tr></thead>
        <tbody>{rows.map(([id, person]) => {
          const counts = selectedMonths.map(month => person.counts.get(month) ?? 0);
          return <tr key={id}><th scope="row">{person.name}</th>
            {multipleMonths && counts.map((count, index) => <td key={selectedMonths[index]}>{count}</td>)}
            <td>{counts.reduce((total, count) => total + count, 0)}</td>
          </tr>;
        })}</tbody>
      </table></div> : <p>Nenhuma escala publicada.</p>}
    </section>
  </>;
}
