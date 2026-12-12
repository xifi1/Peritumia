import { useState, type FormEvent } from "react";
import { api } from "./api";
import AccountLayout from "./AccountLayout";
export type RecoveryAction = "forgot" | "verification" | "reset" | "verify";
export default function AccountRecovery({
  action,
  token,
  onBack,
}: {
  action: RecoveryAction;
  token: string;
  onBack: (message?: string) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const confirm = action === "reset" || action === "verify";
  const title =
    action === "forgot"
      ? "Mot de passe oublié"
      : action === "reset"
        ? "Choisir un nouveau mot de passe"
        : "Vérifier votre adresse e-mail";
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const values = Object.fromEntries(new FormData(event.currentTarget));
    setError("");
    setNotice("");
    setBusy(true);
    try {
      if (action === "reset" && values.password !== values.confirmPassword)
        throw new Error("Les mots de passe ne correspondent pas.");
      if (confirm) {
        await api(`/auth/${action}/confirm`, {
          token,
          ...(action === "reset" ? { password: values.password } : {}),
        });
        onBack(
          action === "reset"
            ? "Mot de passe mis à jour. Les anciennes sessions ont été fermées. Connectez-vous avec votre nouveau mot de passe."
            : "Adresse e-mail vérifiée. Vous pouvez vous connecter.",
        );
      } else {
        const result = await api(
          `/auth/${action === "forgot" ? "reset" : "verify"}/request`,
          { email: values.email },
        );
        setNotice(result.message);
      }
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <AccountLayout
      title={title}
      description={
        confirm
          ? "Le lien est personnel et ne peut être utilisé qu’une fois."
          : "Indiquez l’adresse associée à votre compte sur cette installation."
      }
    >
      {error && (
        <p className="account-error" role="alert">
          {error}
        </p>
      )}
      {notice && <p role="status">{notice}</p>}
      <form onSubmit={submit}>
        {!confirm && (
          <label>
            Adresse e-mail
            <input
              name="email"
              type="email"
              autoComplete="email"
              required
              maxLength={254}
            />
          </label>
        )}
        {action === "reset" && (
          <>
            <label>
              Nouveau mot de passe
              <input
                name="password"
                type="password"
                autoComplete="new-password"
                required
                minLength={15}
                maxLength={128}
                aria-describedby="reset-password-help"
              />
            </label>
            <label>
              Confirmer le mot de passe
              <input
                name="confirmPassword"
                type="password"
                autoComplete="new-password"
                required
                minLength={15}
                maxLength={128}
              />
            </label>
            <p className="field-help" id="reset-password-help">
              Au moins 15 caractères. Toutes vos sessions seront fermées. Vos
              clés d’accès restent obligatoires si vous en avez inscrit.
            </p>
          </>
        )}
        <button className="primary" disabled={busy}>
          {busy
            ? "Patientez…"
            : action === "reset"
              ? "Enregistrer le nouveau mot de passe"
              : action === "verify"
                ? "Confirmer mon adresse e-mail"
                : "Envoyer le lien"}
        </button>
      </form>
      <button className="text-button" disabled={busy} onClick={() => onBack()}>
        Retour à la connexion
      </button>
    </AccountLayout>
  );
}
