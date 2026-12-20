import Link from "next/link";
import { adminSession } from "@/lib/auth";
import { db } from "@/lib/db";
import { ActionButton } from "../../action-button";
import { Feedback } from "../../feedback";
import { savePermissions } from "./actions";
import { ImportForm } from "./import-form";
import "../../conteudo-do-culto/worship.css";

export const metadata = { title: "Administrar conteúdo do culto" };

export default async function WorshipAdmin({ searchParams }: { searchParams: Promise<{ message?: string; error?: string }> }) {
  const [admin, feedback] = await Promise.all([adminSession(), searchParams]);
  if (!admin) return <section className="card auth-panel">
    <h1>Administração do conteúdo do culto</h1>
    <p>Entre como administrador para gerenciar permissões e importações.</p>
    <Link href="/admin" className="button">Entrar na administração</Link>
  </section>;

  const [accounts, songCount] = await Promise.all([
    db.person.findMany({
      where: { active: true, pendingApproval: false, email: { not: null } },
      orderBy: { name: "asc" },
      select: { id: true, name: true, email: true, canEditWorshipNotices: true, canEditWorshipSongs: true },
    }),
    db.worshipSong.count(),
  ]);

  return <>
    <div className="worship-heading page-intro">
      <div><h1>Administrar conteúdo do culto</h1><p>Escolha quem pode editar e importe músicas para a biblioteca.</p></div>
      <Link href="/conteudo-do-culto" className="button secondary">Voltar ao conteúdo do culto</Link>
    </div>
    <Feedback {...feedback} />
    <section className="card">
      <h2>Importar repertório</h2>
      <p><strong>{songCount.toLocaleString("pt-BR")}</strong> {songCount === 1 ? "música" : "músicas"} na biblioteca</p>
      <p>No Holyrics, use <strong>Músicas → Exportar → Exportação em lote → TXT</strong>. Também é possível carregar o modelo JSON.</p>
      <ImportForm />
    </section>
    <section className="card worship-permissions">
      <h2>Permissões por conta</h2>
      <p>Contas ativas podem consultar o conteúdo. Marque quais partes cada pessoa pode editar.</p>
      {!accounts.length && <p>Nenhuma conta ativa e aprovada com e-mail cadastrado.</p>}
      {accounts.map(account => <form key={account.id} action={savePermissions}>
        <input type="hidden" name="personId" value={account.id} />
        <div><strong>{account.name}</strong><small>{account.email}</small></div>
        <div className="actions">
          <label className="worship-checkbox"><input type="checkbox" name="notices" defaultChecked={account.canEditWorshipNotices} />Editar avisos</label>
          <label className="worship-checkbox"><input type="checkbox" name="songs" defaultChecked={account.canEditWorshipSongs} />Editar repertório</label>
          <ActionButton className="secondary" pendingLabel="Salvando." aria-label={"Salvar permissões de " + account.name}>Salvar</ActionButton>
        </div>
      </form>)}
    </section>
  </>;
}
