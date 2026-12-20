import Link from "next/link";
import { personSession } from "@/lib/auth";
import { ScheduleView } from "./schedule-view";

export default async function Schedule({ searchParams }: { searchParams: Promise<{ minhas?: string }> }) {
  const { minhas } = await searchParams;
  const me = await personSession();
  return <>
    <div className="page-intro schedule-intro">
    <h1>Escala geral</h1>
    <p className="no-print">{me ? <Link href={minhas === "1" ? "/escala" : "/escala?minhas=1"}>{minhas === "1" ? "Ver todos os cultos" : "Mostrar só as minhas"}</Link> :
      <Link href="/participar">Entre com seu e-mail para filtrar</Link>}</p>
    </div>
    <ScheduleView personId={minhas === "1" ? me?.id : undefined} />
  </>;
}
