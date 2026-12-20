import { createHash } from "node:crypto";
import nodemailer from "nodemailer";
import { Resend } from "resend";
export type Mail = { subject: string; text: string };
export const appUrl = () => (process.env.APP_URL || "http://localhost:3000").replace(/\/$/, "");

export async function sendMail(to: string, mail: Mail, key: string) {
  // Na demonstração nada sai do servidor: o e-mail fica só como prévia no painel.
  if (process.env.DEMO_MODE === "true") return "PREVIEW" as const;
  if (process.env.EMAIL_MODE === "preview" || (!process.env.EMAIL_MODE && process.env.NODE_ENV !== "production")) return "PREVIEW" as const;
  if (process.env.EMAIL_PROVIDER === "gmail") {
    const user = process.env.GMAIL_USER?.trim();
    const pass = process.env.GMAIL_APP_PASSWORD?.replace(/\s/g, "");
    if (!user || !pass) throw new Error("Configure GMAIL_USER e GMAIL_APP_PASSWORD.");

    const transport = nodemailer.createTransport({
      host: "smtp.gmail.com", port: 465, secure: true, auth: { user, pass },
      connectionTimeout: 10_000, greetingTimeout: 10_000, socketTimeout: 20_000,
    });
    const messageId = createHash("sha256").update(key).digest("hex");
    await transport.sendMail({
      from: { name: "Escala da Multimídia", address: user }, to, ...mail,
      messageId: `<${messageId}@gmail.com>`,
    });
    return "SENT" as const;
  }
  if (!process.env.RESEND_API_KEY || !process.env.EMAIL_FROM) throw new Error("Configure RESEND_API_KEY e EMAIL_FROM.");
  const { error } = await new Resend(process.env.RESEND_API_KEY).emails.send({
    from: process.env.EMAIL_FROM, to, ...mail,
  }, { idempotencyKey: key });
  if (error) throw new Error("Resend: " + error.name);
  return "SENT" as const;
}
