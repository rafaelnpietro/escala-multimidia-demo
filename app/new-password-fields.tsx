export function NewPasswordFields() {
  return <>
    <label className="field">Senha
      <input name="password" type="password" required minLength={12} maxLength={72} autoComplete="new-password" />
    </label>
    <small>Use pelo menos 12 caracteres.</small>
    <label className="field">Confirme a senha
      <input name="confirmPassword" type="password" required minLength={12} maxLength={72} autoComplete="new-password" />
    </label>
  </>;
}
