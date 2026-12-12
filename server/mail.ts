import { PublicError } from "./public-error";
import nodemailer from "nodemailer";
import { z } from "zod";
import { publicAppUrl, serverMode } from "./runtime";

export const mailEnabled = !!process.env.SMTP_HOST;
const tls = process.env.SMTP_TLS || "starttls";
if (mailEnabled && (!publicAppUrl || !["starttls", "implicit"].includes(tls)))
  throw new Error(
    "Configurez PUBLIC_APP_URL et SMTP_TLS (starttls ou implicit).",
  );
if (serverMode && !mailEnabled)
  throw new Error("Le mode serveur nécessite SMTP_HOST et SMTP_FROM.");
const from = mailEnabled ? z.string().email().parse(process.env.SMTP_FROM) : "";
const port = Number(process.env.SMTP_PORT || (tls === "implicit" ? 465 : 587));
if (
  mailEnabled &&
  (!Number.isInteger(port) ||
    port < 1 ||
    port > 65535 ||
    Boolean(process.env.SMTP_USER) !== Boolean(process.env.SMTP_PASSWORD))
)
  throw new Error("Configuration SMTP incomplète ou port invalide.");
const transport = mailEnabled
  ? nodemailer.createTransport({
      host: process.env.SMTP_HOST,
      port,
      secure: tls === "implicit",
      requireTLS: true,
      auth: process.env.SMTP_USER
        ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASSWORD! }
        : undefined,
      tls: { minVersion: "TLSv1.2" },
      connectionTimeout: 10000,
      greetingTimeout: 10000,
      socketTimeout: 15000,
      disableFileAccess: true,
      disableUrlAccess: true,
      logger: false,
      debug: false,
    })
  : undefined;
export function accountLink(
  kind: "invitation" | "reset" | "verify",
  token: string,
) {
  // Fragments are not sent in the HTTP request or ordinary access logs.
  return `${publicAppUrl}/app#${new URLSearchParams({ [kind]: token })}`;
}
export async function sendAccountMail(
  to: string,
  kind: "invitation" | "reset" | "verify",
  token: string,
  workspace?: string,
) {
  if (!transport) throw new Error("L’envoi d’e-mails n’est pas configuré.");
  const subject =
    kind === "invitation"
      ? "Votre invitation Peritumia"
      : kind === "reset"
        ? "Réinitialiser votre mot de passe Peritumia"
        : "Vérifier votre adresse e-mail Peritumia";
  const text =
    kind === "invitation"
      ? `Vous êtes invité à rejoindre le cabinet ${workspace}. Ce lien est valable 7 jours.`
      : kind === "reset"
        ? "Vous avez demandé à réinitialiser votre mot de passe. Ce lien est valable 30 minutes."
        : "Confirmez votre adresse e-mail pour accéder à votre installation. Ce lien est valable 24 heures.";
  try {
    const result = await transport.sendMail({
      from,
      to,
      subject,
      text: `${text}\n\n${accountLink(kind, token)}\n\nSi vous n’êtes pas à l’origine de cette demande, ignorez ce message. Ne partagez pas ce lien.`,
    });
    if (!result.accepted?.length || result.rejected?.length)
      throw new Error("Rejected");
  } catch {
    // Never expose SMTP responses, credentials or recipient addresses in errors/logs.
    throw new PublicError(
      "L’envoi d’e-mail a échoué. Vérifiez la configuration SMTP du serveur.",
    );
  }
}
export async function checkMail() {
  if (!transport) throw new Error("SMTP non configuré.");
  await transport.verify();
}
