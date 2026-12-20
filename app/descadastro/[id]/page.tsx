import { ActionButton } from "../../action-button";
import { notFound } from "next/navigation";
import { constantEqual, personSession, signature } from "@/lib/auth";
import { idSchema } from "@/lib/validation";
import { removePerson } from "@/app/participar/actions";

export default async function Unsubscribe({ params, searchParams }: {
  params: Promise<{ id: string }>; searchParams: Promise<{ s?: string }>;
}) {
  const { id } = await params;
  const { s } = await searchParams;
  if (!idSchema.safeParse(id).success || ((await personSession(true))?.id !== id && !constantEqual(signature(id), typeof s === "string" ? s : ""))) notFound();
  return <section className="card auth-panel"><h1>Excluir meus dados</h1>
    <p>Seu cadastro e e-mail serão removidos. As escalas anteriores manterão um registro anonimizado.</p>
    <form action={removePerson} className="actions"><input type="hidden" name="id" value={id} />
      <input type="hidden" name="signature" value={s ?? ""} /><ActionButton className="danger" pendingLabel="Excluindo…">Confirmar exclusão</ActionButton>
    </form></section>;
}
