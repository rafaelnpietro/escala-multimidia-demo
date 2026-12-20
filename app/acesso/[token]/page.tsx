import { ActionButton } from "../../action-button";
import Link from "next/link";
import { notFound } from "next/navigation";
import { validToken } from "@/lib/auth";
import { Feedback } from "@/app/feedback";
import { NewPasswordFields } from "@/app/new-password-fields";
import { savePassword } from "@/app/participar/actions";

export default async function Access({ params, searchParams }: {
  params: Promise<{ token: string }>;
  searchParams: Promise<{ error?: string }>;
}) {
  const [{ token }, feedback] = await Promise.all([params, searchParams]);
  if (!validToken(token)) notFound();
  return <section className="card auth-panel">
    <h1>Criar ou redefinir senha</h1>
    <Feedback {...feedback} />
    <form action={savePassword}>
      <input name="token" type="hidden" value={token} />
      <NewPasswordFields />
      <div className="actions">
        <ActionButton pendingLabel="Salvando senha…">Salvar senha e entrar</ActionButton>
        <Link href="/participar#recuperar-senha">Solicitar outro link</Link>
      </div>
    </form>
  </section>;
}
