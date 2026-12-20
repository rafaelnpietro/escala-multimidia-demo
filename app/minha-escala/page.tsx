import Link from "next/link";
import { personSession } from "@/lib/auth";
import { volunteerDraft } from "@/lib/volunteer-edit";
import { dateKey, localDate } from "@/lib/calendar";
import { db } from "@/lib/db";
import { Feedback } from "../feedback";
import { PersonForm } from "../person-form";
import { ScheduleView } from "../escala/schedule-view";
import { updateAvailability } from "../participar/actions";

export default async function MySchedule({ searchParams }: { searchParams: Promise<{ message?: string; error?: string }> }) {
  const [person, feedback] = await Promise.all([personSession(), searchParams]);
  if (!person) return <section className="card auth-panel"><h1>Minha escala</h1><Link className="button" href="/participar">Entrar com e-mail e senha</Link></section>;
  const [sections, unavailable] = await Promise.all([
    db.personSection.findMany({ where: { personId: person.id } }),
    db.unavailability.findMany({ where: { personId: person.id } }),
  ]);
  const version = volunteerDraft({ ...person, sections, unavailable }, localDate()).version;
  return <>
    <div className="page-intro"><h1>Minha escala</h1><p>Olá, {person.name}.</p></div>
    <Feedback {...feedback} />
    {!sections.length && person.verified && <section className="card">
      <p>Sua conta tem acesso à área de conteúdo do culto.</p>
      <div className="actions"><Link className="button" href="/conteudo-do-culto">Abrir conteúdo do culto</Link></div>
    </section>}
    {person.verified ? <details className="account-panel no-print">
      <summary className="button">Editar minha disponibilidade<span className="disclosure-chevron" aria-hidden="true" /></summary>
      <div className="card">
        <PersonForm action={updateAvailability} name={person.name} email={person.email ?? undefined}
          sections={sections.map(row => row.section)} unavailable={unavailable.map(row => dateKey(row.date))} consent={!!person.consentAt} version={version} />
      </div>
    </details> : <div className="account-actions no-print"><Link href="/participar">Entrar para editar meus dados</Link></div>}
    {!!sections.length && <ScheduleView personId={person.id} />}
    {person.verified && <div className="account-actions no-print"><Link href={"/descadastro/" + person.id}>Excluir meus dados</Link></div>}
  </>;
}
