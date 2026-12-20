"use client";

import type { ComponentPropsWithoutRef } from "react";
import { useFormStatus } from "react-dom";

type ActionButtonProps = ComponentPropsWithoutRef<"button"> & {
  pendingLabel: string;
  pending?: boolean;
};

export function ActionButton({ children, pendingLabel, pending = false, disabled, name, value, ...props }: ActionButtonProps) {
  const form = useFormStatus();
  const busy = pending || (form.pending && (!name || form.data.get(name) === value));

  return <>
    <button type="submit" {...props} name={name} value={value} disabled={disabled || pending || form.pending} aria-busy={busy}>
      {busy && <span className="action-spinner" aria-hidden="true" />}
      {busy ? pendingLabel : children}
    </button>
    <span className="sr-only" role="status">{busy ? pendingLabel : ""}</span>
  </>;
}
