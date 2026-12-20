import { ActionButton } from "../action-button";
import Link from "next/link";
import { personSession } from "@/lib/auth";
import { Feedback } from "../feedback";
import { PersonForm } from "../person-form";
import { loginVolunteer, register, requestAccess } from "./actions";

export default async function Participate({ searchParams }: { searchParams: Promise<{ message?: string; error?: string }> }) {
  const [feedback, person] = await Promise.all([searchParams, personSession()]);
  return <>
    <h1 className="page-intro">Participar da escala</h1>
    <Feedback {...feedback} />
    <div className={person ? "auth-grid auth-grid-single" : "auth-grid"}>
      <div className="auth-stack">
    <section className="card auth-panel">
      <h2>Já tenho cadastro</h2>
      {person?.verified ? <Link className="button" href="/minha-escala">Ver minha escala</Link> : <form action={loginVolunteer}>
        <div hidden><input name="website" tabIndex={-1} autoComplete="off" /></div>
        <label className="field">E-mail<input name="email" type="email" required maxLength={254} autoComplete="username" /></label>
        <label className="field">Senha<input name="password" type="password" required maxLength={72} autoComplete="current-password" /></label>
        <div className="actions">
          <ActionButton pendingLabel="Entrando…">Entrar</ActionButton>
          <a href="#recuperar-senha">Criar ou redefinir senha</a>
        </div>
      </form>}
    </section>
    <section className="card auth-panel scroll-mt-4" id="recuperar-senha">
      <h2>Criar ou redefinir senha</h2>
      <p>Se já tem um cadastro e precisa criar sua primeira senha ou esqueceu a atual, solicite um link pelo seu e-mail.</p>
      <form action={requestAccess}>
        <div hidden><input name="website" tabIndex={-1} autoComplete="off" /></div>
        <label className="field">E-mail do cadastro<input name="email" type="email" required maxLength={254} autoComplete="email" /></label>
        <ActionButton className="secondary" pendingLabel="Enviando link…">Enviar link por e-mail</ActionButton>
      </form>
    </section>
      </div>
    {!person && <section className="card auth-panel">
      <h2>Primeiro cadastro</h2>
      <p>Seu cadastro será analisado pela administração para liberar seu acesso.</p>
      <PersonForm action={register} registration />
    </section>}
    </div>
  </>;
}
