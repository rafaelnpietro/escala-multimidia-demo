export function ScheduleStatus({ affectedSundays }: { affectedSundays: number }) {
  return affectedSundays > 0
    ? <span className="no-print schedule-status is-pending">
        Revisão da escala pendente: {affectedSundays} {affectedSundays === 1 ? "domingo afetado" : "domingos afetados"}
      </span>
    : <span className="no-print schedule-status">
        Escala em dia
      </span>;
}
