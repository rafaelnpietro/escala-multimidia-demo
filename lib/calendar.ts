export const TIME_ZONE = "America/Sao_Paulo";
const formatter = new Intl.DateTimeFormat("en-CA", {
  timeZone: TIME_ZONE, year: "numeric", month: "2-digit", day: "2-digit",
});
export const localDate = (now = new Date()) => formatter.format(now);
export const dbDate = (date: string) => new Date(date + "T00:00:00.000Z");
export const dateKey = (date: Date) => date.toISOString().slice(0, 10);
export function addDays(date: string, days: number) {
  const value = dbDate(date);
  value.setUTCDate(value.getUTCDate() + days);
  return dateKey(value);
}
export function sundays(start: string, end: string) {
  const first = addDays(start, (7 - dbDate(start).getUTCDay()) % 7);
  const dates: string[] = [];
  for (let date = first; date <= end; date = addDays(date, 7)) dates.push(date);
  return dates;
}
const monthFormatter = new Intl.DateTimeFormat("pt-BR", { month: "long", year: "numeric", timeZone: "UTC" });
export const formatMonth = (month: string) => monthFormatter.format(dbDate(month + "-01"));
/** "Novembro de 2026", para títulos. */
export const monthTitle = (month: string) => { const text = formatMonth(month); return text[0].toUpperCase() + text.slice(1); };
export const formatDate = (date: string) => date.split("-").reverse().join("/");
// Chave de uma área da escala (ex.: "SOM"). As áreas ficam no banco, em SectionSetting.
export type Section = string;
