"use client";

import { useActionState } from "react";
import { ActionButton } from "../../action-button";
import { Feedback } from "../../feedback";
import { importHolyrics, type ImportResult } from "./actions";

export function ImportForm() {
  const [result, action] = useActionState<ImportResult, FormData>(importHolyrics, {});
  return <>
    <form action={action} className="worship-form">
      <label className="field">Arquivos de músicas
        <input type="file" name="catalog" accept=".txt,.json" multiple required />
        <small>Até 50 arquivos e 4 MB por importação. Título e letra são obrigatórios. O autor é opcional.</small>
      </label>
      <div className="actions">
        <ActionButton pendingLabel="Importando.">Importar para a biblioteca</ActionButton>
        <a href="/modelo-repertorio.json" download>Baixar modelo JSON</a>
      </div>
    </form>
    <Feedback message={result.message} error={result.error} />
    {!!result.issues?.length && <details className="worship-disclosure" open>
      <summary>Itens a revisar</summary>
      <ul className="list-disc pl-5">{result.issues.map((issue, index) => <li key={index}>{issue}</li>)}</ul>
      {!!result.remainingIssues && <small>Outras {result.remainingIssues} pendências. Importe em lotes menores para conferir cada item.</small>}
    </details>}
  </>;
}
