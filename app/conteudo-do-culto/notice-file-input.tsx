"use client";

import type { ChangeEvent } from "react";

export function NoticeFileInput({ accept, limit, maxFiles }: { accept: string; limit: number; maxFiles: number }) {
  function validate(event: ChangeEvent<HTMLInputElement>) {
    const input = event.currentTarget;
    const files = Array.from(input.files ?? []);
    const tooLarge = files.reduce((total, file) => total + file.size, 0) > limit;
    input.setCustomValidity(files.length > maxFiles || tooLarge ? "Escolha até 5 arquivos, com até 4 MB no total." : "");
    if (!input.validity.valid) input.reportValidity();
  }
  return <input type="file" name="attachments" multiple accept={accept} onChange={validate} />;
}
