import { useEffect, useState } from "react";
import { api } from "./api";
import { downloadBlob } from "./download";
export async function exportDates(id?: string, matterId?: string) {
  const { text, count } = await api<{ text: string; count: number }>(
    "/calendar/export",
    { id, matterId },
  );
  downloadBlob(
    new Blob([text], { type: "text/calendar;charset=utf-8" }),
    "agenda-peritumia.ics",
  );
  return count;
}
export function CalendarSubscription() {
  const [info, set] = useState<{
    enabled: boolean;
    expires?: number;
    url?: string;
  }>();
  const [message, tell] = useState("");
  const [busy, lock] = useState(false);
  const [agree, check] = useState(false);
  useEffect(() => {
    const c = new AbortController();
    api<{ enabled: boolean; expires?: number }>(
      "/calendar",
      undefined,
      "GET",
      c.signal,
    )
      .then((data) => {
        if (!c.signal.aborted) set(data);
      })
      .catch((e) => {
        if (!c.signal.aborted) tell(e.message);
      });
    return () => c.abort();
  }, []);
  async function act(kind: "export" | "issue" | "delete") {
    lock(true);
    tell("");
    try {
      if (kind === "export") {
        const count = await exportDates();
        tell(count + " échéance(s) exportée(s) selon vos droits.");
        return;
      }
      if (kind === "issue") {
        const link = await api("/calendar", { confirmed: true });
        set({ ...link, enabled: true });
        tell(
          "Copiez ce lien maintenant. Il ne sera plus affiché à la prochaine ouverture.",
        );
      } else {
        await api("/calendar", undefined, "DELETE");
        set({ enabled: true });
        tell(
          "Lien révoqué. Les événements déjà importés peuvent subsister dans l’agenda distant.",
        );
      }
      check(false);
    } catch (e) {
      tell((e as Error).message);
    } finally {
      lock(false);
    }
  }
  return (
    <details className="calendar-sub">
      <summary>Agenda Outlook ou Google Calendar</summary>
      <p>
        Téléchargez les échéances actives exportables de cet espace, y compris
        celles de vos collègues. Le fichier indique les jours et un code par
        événement, sans nom ni intitulé du dossier.
      </p>
      <button
        className="secondary"
        disabled={busy}
        onClick={() => act("export")}
      >
        Télécharger l’agenda (.ics)
      </button>
      {info?.enabled ? (
        <>
          <p>
            Abonnement en lecture seule à mes échéances attribuées, actualisé au
            rythme de l’agenda. Le lien donne accès aux dates pendant 90 jours à
            toute personne qui le détient, y compris le fournisseur de votre
            agenda. La révocation du lien ne supprime pas les copies existantes.
          </p>
          {info.expires ? (
            <>
              <p>
                Actif jusqu’au{" "}
                {new Date(info.expires).toLocaleDateString("fr-FR")}
              </p>
              {info.url && (
                <label>
                  Adresse à ajouter par URL dans votre agenda
                  <input
                    readOnly
                    value={info.url}
                    onFocus={(e) => e.target.select()}
                  />
                </label>
              )}
              <button
                disabled={busy}
                className="danger-text"
                onClick={() => act("delete")}
              >
                Révoquer le lien
              </button>
            </>
          ) : (
            <>
              <label className="search-toggle">
                <input
                  type="checkbox"
                  checked={agree}
                  onChange={(e) => check(e.target.checked)}
                />
                J’autorise le partage de ces dates par lien.
              </label>
              <button
                className="secondary"
                disabled={busy || !agree}
                onClick={() => act("issue")}
              >
                Créer un lien d’abonnement
              </button>
            </>
          )}
        </>
      ) : (
        info && (
          <p>
            L’abonnement en ligne nécessite un serveur de cabinet en HTTPS. En
            local, importez le fichier dans votre agenda.
          </p>
        )
      )}
      {message && <p role="status">{message}</p>}
    </details>
  );
}
