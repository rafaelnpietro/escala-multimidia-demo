"use client";
import { useState } from "react";

export function Share({ title, lines }: { title: string; lines: string[] }) {
  const [message, setMessage] = useState("");
  async function copy() {
    try { await navigator.clipboard.writeText([title, ...lines].join("\n")); setMessage("Texto copiado."); }
    catch { setMessage("O navegador bloqueou a cópia."); }
  }
  function image() {
    const canvas = document.createElement("canvas");
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    canvas.width = 1000;
    ctx.font = "24px system-ui";
    const rows = lines.flatMap(line => {
      const wrapped: string[] = [];
      let current = "";
      for (const word of line.split(/\s+/)) {
        const next = current ? current + " " + word : word;
        if (current && ctx.measureText(next).width > 910) { wrapped.push(current); current = word; }
        else current = next;
      }
      return [...wrapped, current];
    });
    canvas.height = 130 + rows.length * 36;
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = "#24251f";
    ctx.font = "bold 34px system-ui";
    ctx.fillText(title, 45, 65);
    ctx.fillStyle = "#e8c55a";
    ctx.fillRect(45, 80, 120, 6);
    ctx.fillStyle = "#24251f";
    ctx.font = "24px system-ui";
    rows.forEach((row, i) => ctx.fillText(row, 45, 110 + i * 36, 910));
    const link = document.createElement("a");
    link.download = "escala-multimidia.png";
    link.href = canvas.toDataURL("image/png");
    link.click();
  }
  return <div className="actions no-print">
    <button className="secondary" onClick={copy}>Copiar texto</button>
    <button className="secondary" onClick={() => window.print()}>Imprimir / salvar PDF</button>
    <button className="secondary" onClick={image}>Baixar imagem</button><small role="status">{message}</small>
  </div>;
}
