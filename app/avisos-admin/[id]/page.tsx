import { ActionButton } from "../../action-button";
import { notFound } from "next/navigation";
import { constantEqual, signature } from "@/lib/auth";
import { idSchema } from "@/lib/validation";
import { stopAdminAlerts } from "./actions";

export default async function AdminAlerts({ params, searchParams }: {
  params: Promise<{ id: string }>; searchParams: Promise<{ s?: string }>;
}) {
  const [{ id }, { s }] = await Promise.all([params, searchParams]);
  if (!idSchema.safeParse(id).success || typeof s !== "string" || !constantEqual(signature("admin/" + id), s)) notFound();
  return <section className="card auth-panel"><h1>Parar de receber avisos administrativos</h1><p>O acesso administrativo continuará disponível.</p>
    <form action={stopAdminAlerts} className="actions"><input type="hidden" name="id" value={id} />
      <input type="hidden" name="signature" value={s} /><ActionButton className="danger" pendingLabel="Desativando…">Desativar avisos</ActionButton>
    </form></section>;
}
