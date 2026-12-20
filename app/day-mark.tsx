const month = new Intl.DateTimeFormat("pt-BR", { month: "short", timeZone: "UTC" });

/** Data de domingo em destaque: dia grande e mês abreviado. `date` no formato AAAA-MM-DD. */
export function DayMark({ date, year = false }: { date: string; year?: boolean }) {
  const value = new Date(date + "T00:00:00Z");
  const label = month.format(value).replace(".", "") + (year ? " " + date.slice(0, 4) : "");
  return <span className="day-mark">
    <time dateTime={date}>{date.slice(8, 10)}</time>
    <span className="day-month">{label}</span>
  </span>;
}
