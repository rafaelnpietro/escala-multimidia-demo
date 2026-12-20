import Link from "next/link";
import { connection } from "next/server";
import { conflictingSundaysByMonth } from "@/lib/availability-conflicts";
import { monthTitle, localDate } from "@/lib/calendar";
import { db } from "@/lib/db";
import { readScheduleMonths } from "@/lib/schedule-db";
import { ScheduleStatus } from "./escala/schedule-status";
import { DayMark } from "./day-mark";
import { dbDate, dateKey } from "@/lib/calendar";
import { readAreaLabels } from "@/lib/sections";
import { settingsFor } from "@/lib/schedule-db";
import { ensureDemoData } from "@/lib/demo";

async function nextSunday(today: string) {
  const service = await db.service.findFirst({
    where: { date: { gte: dbDate(today) } }, orderBy: { date: "asc" },
    include: { assignments: { orderBy: { slot: "asc" }, include: { person: { select: { name: true } } } } },
  });
  if (!service) return null;
  const [settings, labels] = await Promise.all([settingsFor(db), readAreaLabels(db)]);
  const team = Object.keys(settings).filter(key => settings[key] > 0 || service.assignments.some(item => item.section === key))
    .map(key => ({ key, label: labels[key] ?? key, names: service.assignments.filter(item => item.section === key).map(item => item.person.name) }));
  return { date: dateKey(service.date), cancelled: service.cancelled, note: service.note, team };
}

function HomeIntro({ status }: { status: [string[], Map<string, number>] | null }) {
  return <>
    <section className="home-side">
      <h1>Escala da Multimídia</h1>
      <p>Som, transmissão e projeção dos cultos de domingo da Igreja Exemplo (dados fictícios). Avise os domingos em que não pode servir e acompanhe sua escala.</p>
      <div className="actions home-actions">
        <Link className="button" href="/participar">Participar ou atualizar meus dados</Link>
      </div>
      <small>Já tem cadastro? Entre com seu e-mail e senha em Participar.</small>

      <section className="home-months" aria-labelledby="escala-mensal">
        <h2 id="escala-mensal">Escala por mês</h2>
        {status === null ? <p className="notice error">Não foi possível carregar a escala. Atualize a página.</p> :
          !status[0].length ? <p className="notice">A escala ainda não foi gerada.</p> :
          <ul className="month-list">
            {status[0].map(month => <li key={month} className="month-row">
              <Link className="month-link" href={"/escala#mes-" + month}>{monthTitle(month)}</Link>
              <ScheduleStatus affectedSundays={status[1].get(month) ?? 0} />
            </li>)}
          </ul>}
      </section>
    </section>
  </>;
}

export default async function Home() {
  await connection();
  await ensureDemoData().catch(() => null);
  const today = localDate();
  const status = await Promise.all([readScheduleMonths(db, today), conflictingSundaysByMonth(db, today)]).catch(() => null);
  const next = await nextSunday(today).catch(() => null);
  return <>
  <div className="home-board">
    <HomeIntro status={status} />
    <section className="next-sunday" aria-labelledby="proximo-domingo">
      {next ? <>
        <div className="next-sunday-head">
          <h2 id="proximo-domingo" className="sr-only">Próximo domingo</h2>
          <DayMark date={next.date} />
          <p>Quem serve no próximo domingo</p>
        </div>
        {next.cancelled ? <p className="notice">Culto cancelado.</p> : <dl className="team-list">
          {next.team.map(({ key, label, names }) => <div key={key}>
            <dt>{label}</dt>
            <dd className={names.length ? undefined : "vacant"}>{names.join(", ") || "Sem responsável"}</dd>
          </div>)}
        </dl>}
        {next.note && <p className="next-sunday-note">{next.note}</p>}
        <div className="actions"><Link className="button secondary" href="/escala">Ver a escala completa</Link></div>
      </> : <>
        <h2 id="proximo-domingo">Próximo domingo</h2>
        <p className="notice">A escala dos próximos domingos ainda não foi gerada.</p>
      </>}
    </section>

  </div>

    <section id="tutorial" className="tutorial scroll-mt-4" aria-labelledby="tutorial-titulo">
      <h2 id="tutorial-titulo">Tutorial da escala</h2>
      <div className="tutorial-grid">
        <details open className="tutorial-part">
          <summary>Para voluntários</summary>
          <ol className="mt-3 list-decimal space-y-3 pl-5">
            <li><strong>Faça seu cadastro.</strong> Em <Link className="underline" href="/participar">Participar</Link>, vá a <strong>Primeiro cadastro</strong>, informe seus dados e crie sua senha e escolha como participa. Se for da equipe de multimídia, marque as áreas em que serve e os domingos em que está indisponível. Para acessar o conteúdo do culto sem participar da escala, escolha <strong>Visualizador / Outros ministérios</strong>. Clique em <strong>Enviar cadastro</strong>. Aguarde a aprovação da administração.</li>
            <li><strong>Acesse sua escala.</strong> Em <Link className="underline" href="/participar">Participar</Link>, use <strong>Já tenho cadastro</strong> para entrar com seu e-mail e sua senha. Se já tem cadastro e ainda precisa criar uma senha, ou se esqueceu a atual, use <Link className="underline" href="/participar#recuperar-senha">Criar ou redefinir senha</Link>.</li>
            <li><strong>Avise se sua disponibilidade mudar.</strong> Em <Link className="underline" href="/minha-escala">Minha escala</Link>, abra <strong>Editar minha disponibilidade</strong>, ajuste suas áreas ou os domingos marcados e salve. Se o ajuste afetar um domingo em que você está escalado, o app avisa a administração para revisar a escala.</li>
            <li><strong>Consulte ou compartilhe.</strong> Abra a <Link className="underline" href="/escala">Escala geral</Link> para ver a equipe de cada domingo. Você pode copiar o texto para o WhatsApp, baixar uma imagem ou imprimir e salvar em PDF.</li>
          </ol>
        </details>
        <details className="tutorial-part">
          <summary>Para quem organiza a escala</summary>
          <ol className="mt-3 list-decimal space-y-3 pl-5">
            <li><strong>Aprove novos voluntários.</strong> Entre em <Link className="underline" href="/admin">Administração</Link>, abra <strong>Voluntários</strong> e revise os <strong>Cadastros pendentes</strong>. Clique em <strong>Aprovar cadastro</strong> para habilitar a pessoa.</li>
            <li><strong>Configure e gere a escala.</strong> Em <strong>Áreas da equipe</strong>, adicione, renomeie ou remova áreas (Som, Transmissão, Iluminação…) e ajuste quantas pessoas cada uma precisa por domingo. Clique em <strong>Salvar vagas</strong> e aprove a proposta. Use <strong>Gerar / recalcular escala</strong> para preencher os próximos domingos. A partir de novembro, o painel oferece a opção de estender a escala até o fim do ano seguinte.</li>
            <li><strong>Edite voluntários.</strong> Em <strong>Voluntários</strong>, clique em <strong>Editar voluntários</strong>, abra os cadastros que deseja alterar e salve todos de uma vez. Se surgir um conflito, confira o aviso no painel e use <strong>Gerar / recalcular escala</strong> para revisar os próximos domingos.</li>
            <li><strong>Faça trocas e ajustes.</strong> Em <strong>Cultos e escala</strong>, clique em <strong>Editar cultos</strong> e abra as datas desejadas. Escolha os responsáveis, marque <strong>Fixar</strong> se precisar manter uma atribuição válida nos recálculos ou adicione uma observação pública. Clique em <strong>Salvar alterações</strong> para gravar tudo de uma vez.</li>
            <li><strong>Acompanhe a escala.</strong> Confira os cultos com vagas <strong>sem responsável</strong>, veja a distribuição em <strong>Frequência</strong> e consulte os registros em <strong>Histórico e e-mails</strong>.</li>
          </ol>
        </details>
      </div>
    </section>
  </>;
}
