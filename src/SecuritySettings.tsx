import { useEffect, useLayoutEffect, useRef, useState } from "react";
import {
  ArrowClockwise,
  ArrowRight,
  LockSimple,
  WarningCircle,
} from "@phosphor-icons/react";
import type { StorageStatus } from "../shared/security";
import { api } from "./api";
import { Busy, Modal, useFocusReturn } from "./components";
import "./security-settings.css";

const modes = {
  automatic: "Automatique",
  manual: "Manuel",
  test: "Environnement de test",
};

function dateLabel(value: string) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? (
    "Non renseignée"
  ) : (
    <time dateTime={value}>
      {date.toLocaleString("fr-FR", { dateStyle: "long", timeStyle: "short" })}
    </time>
  );
}

function RecoveryFingerprint({ id }: { id: string }) {
  return (
    <details className="recovery-print">
      <summary>
        Empreinte publique{" "}
        <code>
          {id.slice(0, 10)}…{id.slice(-10)}
        </code>
      </summary>
      <code>{id}</code>
      <p>
        Pour identifier la clé de secours, comparez toute l’empreinte sur
        l’hôte.
      </p>
    </details>
  );
}

const steps = [
  "Retrouver la clé de secours",
  "Vérifier la sauvegarde",
  "Restaurer sur une installation neuve",
];

function RecoveryGuide({
  server,
  id,
  close,
}: {
  server: boolean;
  id: string;
  close: () => void;
}) {
  const [step, setStep] = useState(0);
  const title = useRef<HTMLHeadingElement>(null);
  const script = server
    ? "./scripts/peritumia-server.sh"
    : "./scripts/peritumia.sh";
  useEffect(() => {
    title.current?.focus();
  }, [step]);

  return (
    <Modal title="Préparer une récupération" onClose={close}>
      <div className="recovery-guide">
        <h3 ref={title} tabIndex={-1}>
          <span>
            Étape {step + 1} sur {steps.length}
          </span>
          {steps[step]}
        </h3>
        {step === 0 && (
          <>
            <p>
              Retrouvez le fichier de secours conservé hors du serveur.{" "}
              <strong>Ne le déposez jamais dans le navigateur.</strong>
            </p>
            <RecoveryFingerprint id={id} />
            <p>
              Si l’hôte d’origine est accessible et de confiance, enregistrez
              vos documents et fermez l’éditeur. Notez les étapes du guide, puis
              arrêtez le service et vérifiez le kit actuel dans le terminal.
            </p>
            <code>{script} stop</code>
            <code>{script} recovery-check FICHIER_SECOURS</code>
          </>
        )}
        {step === 1 && (
          <>
            <p>
              Vérifiez l’origine et la date de la sauvegarde dans un registre
              indépendant. Retrouvez la clé qui lui correspond.
            </p>
            <p>
              Pour un essai, vous pouvez créer une sauvegarde dans un dossier
              neuf sur l’hôte d’origine. Cette opération interrompt le service.
            </p>
            <code>{script} backup NOUVEAU_DOSSIER</code>
            <p>
              Sur l’hôte de destination, initialisez un projet Docker sans le
              démarrer. Vérifiez l’archive avec les chemins de la sauvegarde et
              du kit correspondant.
            </p>
            <code>
              {script} check-backup DOSSIER_SAUVEGARDE FICHIER_SECOURS
            </code>
          </>
        )}
        {step === 2 && (
          <>
            <p>
              Utilisez un volume vide sur l’hôte de destination.{" "}
              <strong>Restaurez avant le premier démarrage.</strong>
            </p>
            <p>
              Ajoutez <code>--manual</code> pour définir une phrase secrète au
              démarrage ou <code>--automatic</code> pour choisir le
              déverrouillage automatique. Ce choix est obligatoire sur le
              serveur et lorsque la sauvegarde vient d’une installation en mode
              manuel. Sur le serveur, préparez un nouveau fichier de secours
              hors hôte et conservez le nom de domaine des clés d’accès.
            </p>
            <code>{script} restore DOSSIER_SAUVEGARDE FICHIER_SECOURS</code>
            <p>
              Après restauration, démarrez le projet et contrôlez un dossier,
              ses pièces et les versions d’un document. Remettez la clé à l’abri
              hors ligne.
            </p>
          </>
        )}
        <p className="recovery-note">
          Ce guide n’exécute aucune commande.{" "}
          {server ? (
            "Exemples pour un serveur de cabinet."
          ) : (
            <>
              Exemples pour Docker en local. Pour Node.js, voir{" "}
              <code>docs/security/chiffrement.md</code>.
            </>
          )}
        </p>
        <div className="modal-footer">
          {step > 0 && (
            <button className="secondary" onClick={() => setStep(step - 1)}>
              Retour
            </button>
          )}
          {step + 1 < steps.length ? (
            <button className="primary" onClick={() => setStep(step + 1)}>
              Suivant <ArrowRight size={16} aria-hidden="true" />
            </button>
          ) : (
            <button className="primary" onClick={close}>
              Fermer le guide
            </button>
          )}
        </div>
      </div>
    </Modal>
  );
}

export default function SecuritySettings({
  server,
  onReady,
}: {
  server: boolean;
  onReady?: () => void;
}) {
  const [status, setStatus] = useState<StorageStatus>();
  const [error, setError] = useState(false);
  const [refresh, setRefresh] = useState(0);
  const [guide, setGuide] = useState(false);
  const trigger = useFocusReturn(guide);
  const control = useRef<HTMLButtonElement>(null);
  const restore = useRef(false);
  function reload() {
    restore.current = true;
    setRefresh((n) => n + 1);
  }
  useLayoutEffect(() => {
    if (!status && !error) return;
    onReady?.();
    if (!restore.current) return;
    restore.current = false;
    if (document.activeElement === document.body) control.current?.focus();
  }, [status, error, onReady]);
  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    setError(false);
    setStatus(undefined);
    api<StorageStatus>("/security/storage", undefined, "GET", signal)
      .then((result) => {
        if (!signal.aborted) setStatus(result);
      })
      .catch(() => {
        if (!signal.aborted) setError(true);
      });
    return () => controller.abort();
  }, [refresh]);

  if (!status && !error) return <Busy text="Vérification du chiffrement…" />;
  if (!status)
    return (
      <section className="settings-panel security-panel">
        <h2>Chiffrement au repos</h2>
        <p role="alert">
          Impossible de vérifier le chiffrement de cette installation. Vérifiez
          votre accès administrateur et réessayez.
        </p>
        <button className="secondary" ref={control} onClick={reload}>
          Réessayer
        </button>
      </section>
    );
  const script = server
    ? "./scripts/peritumia-server.sh"
    : "./scripts/peritumia.sh";
  return (
    <div className="security-grid">
      <section
        className="settings-panel security-panel"
        aria-label="Chiffrement au repos"
      >
        <div className="security-heading">
          <h2>Chiffrement au repos</h2>
          <button className="secondary" ref={control} onClick={reload}>
            <ArrowClockwise size={16} aria-hidden="true" /> Actualiser
          </button>
        </div>
        <div className="security-state" role="status">
          {status.encrypted ? (
            <>
              <LockSimple size={19} aria-hidden="true" /> Base de données
              chiffrée
            </>
          ) : (
            <>
              <WarningCircle size={19} aria-hidden="true" /> Base de données non
              chiffrée
            </>
          )}
        </div>
        {status.encrypted ? (
          <dl className="security-facts">
            <div>
              <dt>Moteur</dt>
              <dd>{status.engine}</dd>
            </div>
            <div>
              <dt>Déverrouillage</dt>
              <dd>{modes[status.mode]}</dd>
            </div>
            <div>
              <dt>Activation</dt>
              <dd>{dateLabel(status.initializedAt)}</dd>
            </div>
            <div>
              <dt>Dernière rotation de la clé</dt>
              <dd>
                {status.rotatedAt
                  ? dateLabel(status.rotatedAt)
                  : "Clé initiale"}
              </dd>
            </div>
          </dl>
        ) : (
          <p>
            Contactez la personne qui héberge Peritumia pour préparer la
            migration de la base.
          </p>
        )}
        <p>
          Ce contrôle concerne la base de l’installation. L’index public LEGI
          reste en clair. Chiffrez aussi le disque qui héberge les caches et
          journaux d’Euro-Office.
        </p>
      </section>
      {status.encrypted && (
        <section
          className="settings-panel security-panel"
          aria-label="Récupération et rotation"
        >
          <h2>Récupération et rotation</h2>
          {status.recoveryId ? (
            <>
              <p>
                La clé de la base peut être récupérée avec le fichier de
                secours. Conservez-le hors ligne, séparément des sauvegardes.
              </p>
              <dl className="security-facts">
                <div>
                  <dt>Protection hybride de la clé</dt>
                  <dd>{status.profile}</dd>
                </div>
              </dl>
              <RecoveryFingerprint id={status.recoveryId} />
              <button
                type="button"
                className="primary"
                onClick={(event) => {
                  trigger.current = event.currentTarget;
                  setGuide(true);
                }}
              >
                Préparer une récupération{" "}
                <ArrowRight size={16} aria-hidden="true" />
              </button>
            </>
          ) : (
            <p>
              {status.mode === "test"
                ? "Cette installation de test n’a pas de kit de secours."
                : "Aucune empreinte de secours disponible pour cette installation."}
            </p>
          )}
          {status.recoveryId && (
            <details className="rotation-guide">
              <summary>Comment renouveler la clé de la base ?</summary>
              <p>
                Enregistrez les documents en cours et fermez l’éditeur. Vérifiez
                le kit et la sauvegarde avec le guide ci-dessus. Arrêtez le
                service avant la rotation sur l’hôte.
              </p>
              <code>{script} stop</code>
              <code>{script} rotate-key</code>
              <p>
                Le kit de secours reste le même. Créez une nouvelle sauvegarde
                après la rotation, puis redémarrez le service.
              </p>
              {!server && (
                <p>
                  Cette commande concerne Docker. Avec Node.js sur l’hôte,
                  consultez <code>docs/security/chiffrement.md</code>.
                </p>
              )}
            </details>
          )}
        </section>
      )}
      {guide && (
        <RecoveryGuide
          server={server}
          id={status.recoveryId}
          close={() => setGuide(false)}
        />
      )}
    </div>
  );
}
