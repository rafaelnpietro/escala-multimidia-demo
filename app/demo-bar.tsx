import { enterAsAdmin, enterAsVolunteer } from "./demo/actions";
import { demoMode } from "@/lib/demo";

/** Faixa do modo demonstração: explica o cenário e oferece entrada com um clique. */
export function DemoBar() {
  if (!demoMode) return null;
  return <aside className="demo-bar" aria-label="Demonstração">
    <p><strong>Demonstração.</strong> Igreja, pessoas e e-mails são fictícios. Nenhum e-mail é enviado e os dados voltam ao início todos os dias.</p>
    <div className="demo-bar-actions">
      <form action={enterAsAdmin}><button type="submit">Entrar como administração</button></form>
      <form action={enterAsVolunteer}><button type="submit">Entrar como voluntária</button></form>
    </div>
  </aside>;
}
