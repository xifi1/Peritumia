import { useState, type ReactNode, type ComponentType } from "react";
import {
  ArrowRight,
  ArrowUpRight,
  CheckCircle,
  WarningCircle,
  FileText,
} from "@phosphor-icons/react";
import {
  balance,
  statusOf,
  treatmentLabels,
  type Treatment,
} from "../../shared/prebilling";
import { formatFee } from "../../shared/matter-fees";
import {
  activeAnswers,
  questions,
  type Answers,
  type Questionnaire,
} from "../../shared/questionnaires";
import type { JourneySlug } from "./journeys";
import { matters } from "./data";
import { Reader, formatDay, type Reading } from "./Reader";
import {
  brumes,
  demoBill,
  decision,
  findExhibits,
  publications,
  instruments,
  installment,
  consultedAt,
  quote,
  rivage,
  searches,
  verriere,
} from "./journeyData";
import "./journey.css";

type Content = { children: ReactNode };

function Pane({ title, children }: { title: string } & Content) {
  return (
    <section className="lab-pane">
      <h2 tabIndex={-1}>{title}</h2>
      {children}
    </section>
  );
}
function Check({
  value,
  change,
  children,
}: { value: boolean; change: (v: boolean) => void } & Content) {
  return (
    <label className="lab-check">
      <input
        type="checkbox"
        checked={value}
        onChange={(e) => change(e.currentTarget.checked)}
      />
      <span>{children}</span>
    </label>
  );
}
function Select({
  label,
  options,
  value,
  change,
}: {
  label: string;
  options: readonly string[];
  value: number;
  change: (i: number) => void;
}) {
  return (
    <label className="lab-field">
      {label}
      <select
        value={value}
        onChange={(e) => change(Number(e.currentTarget.value))}
      >
        {options.map((v, i) => (
          <option value={i} key={v}>
            {v}
          </option>
        ))}
      </select>
    </label>
  );
}
function Choices({
  title,
  options,
  value,
  change,
}: {
  title: string;
  options: readonly string[];
  value: number;
  change: (i: number) => void;
}) {
  return (
    <div className="lab-options" role="group" aria-label={title}>
      {options.map((item, i) => (
        <button
          type="button"
          key={item}
          aria-pressed={i === value}
          onClick={() => change(i)}
        >
          {item}
        </button>
      ))}
    </div>
  );
}
function Action({
  run,
  disabled,
  children,
}: { run: () => void; disabled?: boolean } & Content) {
  return (
    <button
      type="button"
      className="visit-action"
      disabled={disabled}
      onClick={run}
    >
      {children}
      <ArrowRight size={16} aria-hidden="true" />
    </button>
  );
}
function Result({
  children,
  warning = false,
}: Content & { warning?: boolean }) {
  const Icon = warning ? WarningCircle : CheckCircle;
  return (
    <p
      className={"lab-result" + (warning ? " lab-warning" : "")}
      role="status"
      tabIndex={-1}
    >
      <Icon weight="fill" size={18} aria-hidden="true" />
      <span>{children}</span>
    </p>
  );
}
function Source({ url, children }: { url: string } & Content) {
  return (
    <a
      className="visit-link"
      href={url}
      target="_blank"
      rel="noopener noreferrer"
    >
      {children}
      <ArrowUpRight size={15} aria-hidden="true" />
    </a>
  );
}
function Original({ reading, children }: { reading: Reading } & Content) {
  const [open, show] = useState(false);
  return (
    <>
      <button
        type="button"
        className="visit-link"
        onClick={() => show(true)}
        aria-haspopup="dialog"
      >
        <FileText size={17} aria-hidden="true" />
        {children}
        <ArrowUpRight size={15} aria-hidden="true" />
      </button>
      {open && <Reader initial={reading} close={() => show(false)} />}
    </>
  );
}

function Negotiation() {
  const [choice, choose] = useState(0);
  const [step, stage] = useState<"draft" | "proposed" | "accepted" | "refused">(
    "draft",
  );
  const proposal = ["28\u00a0800", "14\u00a0400"][choice];
  const original = rivage.issues[3].right.quote;
  const revised =
    "Le plafond global de responsabilité du prestataire est fixé à " +
    proposal +
    "\u00a0euros par année contractuelle. Il ne s’applique pas en cas de faute lourde ou dolosive.";
  return (
    <>
      <Pane title="Responsabilité · Clause 4">
        <p>
          Le prestataire propose un plafond global de 1 440 €, soit 10 % du
          forfait annuel de 14 400 € HT.
        </p>
        <Original
          reading={{
            matter: rivage,
            kind: "pieces",
            index: 1,
            quote: original,
          }}
        >
          Lire la version B
        </Original>
        {step === "draft" ? (
          <>
            <Choices
              title="Réponse du cabinet"
              options={["Position du cabinet", "Repli"]}
              value={choice}
              change={choose}
            />
            <div className="lab-note">
              <strong>Motif interne</strong>
              <p>
                {choice === 0
                  ? "Proposer deux années de forfait et comparer ce plafond au coût prévisible d’une interruption longue."
                  : "Négocier au moins une année de forfait et chiffrer le risque avec le client."}
              </p>
            </div>
            <Action run={() => stage("proposed")}>Proposer dans Word</Action>
          </>
        ) : (
          <>
            <p>
              Le motif reste dans le tableau de négociation. La proposition
              seule figure dans le document.
            </p>
            <button
              type="button"
              className="visit-link"
              onClick={() => stage("draft")}
            >
              Revoir la réponse
            </button>
          </>
        )}
      </Pane>
      <Pane
        title={
          step === "draft"
            ? "Aperçu de la réponse"
            : "Word · Suivi des modifications"
        }
      >
        <blockquote>
          {step === "proposed" || step === "draft" ? (
            <>
              <del>
                {original.replace("1 440 euros", "1\u00a0440\u00a0euros")}
              </del>{" "}
              <ins>{revised}</ins>
            </>
          ) : step === "accepted" ? (
            revised
          ) : (
            original
          )}
        </blockquote>
        {step === "proposed" ? (
          <div className="lab-row">
            <Action run={() => stage("accepted")}>Accepter la révision</Action>
            <button
              type="button"
              className="visit-link"
              onClick={() => stage("refused")}
            >
              Refuser
            </button>
          </div>
        ) : step === "draft" ? (
          <small>
            Ces montants sont des pistes de négociation. Vérifiez que le plafond
            ne vide pas l’obligation essentielle du prestataire de sa substance
            (art. 1170 du Code civil).
          </small>
        ) : (
          <Result>
            {step === "accepted"
              ? "Révision acceptée dans Word. Cette opération ne vaut pas accord des parties sur le contrat."
              : "Révision refusée. Le texte du prestataire est conservé."}
          </Result>
        )}
        {step !== "draft" && (
          <small>
            L’avocat doit obtenir une autorisation spéciale écrite du client
            avant de l’engager irrévocablement par une offre.
          </small>
        )}
      </Pane>
    </>
  );
}

const delivery: Questionnaire = {
  kind: "delivery",
  extra: "Les plateaux ont-ils été remplacés ?",
};
const sample: Answers = {
  counterparty: "Mobilier Solance",
  reference: "MS-417",
  issue: "Non-conformité",
  receipt: "Oui",
  reservations:
    "Deux plateaux présentent un éclat sur le chant, emballages déchirés.",
  substitute: "Photos de la mise en place dans la salle.",
  exchanges:
    "Solance conteste les réserves dans ses conclusions du 8 décembre.",
  objective: "Obtenir le remplacement des deux plateaux.",
  extra: "Pas encore.",
};
function ClientForm() {
  const [step, stage] = useState<"form" | "paused" | "review" | "letter">(
    "form",
  );
  const [answers, answer] = useState(sample);
  const [selection, select] = useState<string[]>([]);
  const [replacement, replaced] = useState(0);
  const receipt = answers.receipt === "Oui";
  const branch = receipt ? "reservations" : "substitute";
  const fields = questions(delivery, answers).fields;
  const chosen = fields.filter((f) => selection.includes(f.id));
  const proposed = answers[branch] || sample[branch];
  const review = step === "review" || step === "letter";
  const changeReceipt = (i: number) =>
    answer(
      activeAnswers(delivery, { ...answers, receipt: i === 0 ? "Oui" : "Non" }),
    );
  return (
    <>
      <Pane
        title={
          review ? "Cabinet · Réponses reçues" : "Client · Livraison contestée"
        }
      >
        <small>Commande MS-417 · Mobilier Solance</small>
        {step === "paused" ? (
          <>
            <p>
              Le brouillon est conservé le temps de cet essai. Dans votre
              installation, le client le retrouve avec son lien et son code tant
              que l’accès reste valide.
            </p>
            <Action run={() => stage("form")}>
              Reprendre le questionnaire
            </Action>
          </>
        ) : !review ? (
          <>
            <p>Disposez-vous du bon de réception ?</p>
            <Choices
              title="Bon de réception disponible"
              value={receipt ? 0 : 1}
              options={["Oui", "Non"]}
              change={changeReceipt}
            />
            <div className="lab-note">
              <strong>{fields.find((f) => f.id === branch)?.label}</strong>
              <p>{proposed}</p>
            </div>
            <Select
              label={delivery.extra}
              value={replacement}
              change={replaced}
              options={["Pas encore.", "Oui, le 11 décembre."]}
            />
            <div className="lab-row">
              <Action
                run={() => {
                  answer(
                    activeAnswers(delivery, {
                      ...answers,
                      [branch]: proposed,
                      extra: replacement
                        ? "Oui, le 11 décembre."
                        : "Pas encore.",
                      objective: replacement
                        ? "Vérifier le solde de la commande."
                        : sample.objective,
                    }),
                  );
                  stage("review");
                }}
              >
                Transmettre mes réponses
              </Action>
              <button
                type="button"
                className="visit-link"
                onClick={() => stage("paused")}
              >
                Mettre en pause
              </button>
            </div>
          </>
        ) : step === "review" ? (
          <>
            <p>Choisissez les éléments à reprendre dans le courrier.</p>
            {fields
              .filter((f) =>
                [branch, "exchanges", "extra", "objective"].includes(f.id),
              )
              .map((f) => (
                <Check
                  key={f.id}
                  value={selection.includes(f.id)}
                  change={(yes) =>
                    select(
                      yes
                        ? [...selection, f.id]
                        : selection.filter((id) => id !== f.id),
                    )
                  }
                >
                  <strong>{f.short}</strong>
                  <small>{answers[f.id]}</small>
                </Check>
              ))}
            <Action disabled={!chosen.length} run={() => stage("letter")}>
              Créer le projet
            </Action>
          </>
        ) : (
          <p>
            Le questionnaire est clos. Les réponses d’origine restent dans le
            suivi client.
          </p>
        )}
      </Pane>
      <Pane title={review ? "Projet de courrier" : "Aperçu du questionnaire"}>
        {review ? (
          <>
            <p>Madame,</p>
            {chosen.length ? (
              <>
                <p>
                  Nous avons retenu les éléments suivants pour préparer votre
                  dossier.
                </p>
                {chosen.map((f) => (
                  <p key={f.id}>
                    <strong>{f.short}.</strong> {answers[f.id]}
                  </p>
                ))}
                <p>
                  Merci de nous indiquer toute précision utile avant notre
                  rendez-vous.
                </p>
              </>
            ) : (
              <small>Les réponses sélectionnées apparaîtront ici.</small>
            )}
            {step === "letter" && (
              <Result>
                Projet créé dans la simulation. Aucun courrier envoyé.
              </Result>
            )}
          </>
        ) : (
          <>
            <h3>Justificatifs à examiner</h3>
            <ul>
              {questions(delivery, answers).pieces.map((label) => (
                <li key={label}>{label}</li>
              ))}
            </ul>
            <small>
              Le cabinet a déjà une copie du recto. La réponse de la cliente
              sert à adapter les questions, sans modifier les pièces ni les
              demandes du dossier.
            </small>
          </>
        )}
      </Pane>
    </>
  );
}

function CaseLaw() {
  const [checked, check] = useState(false);
  const [step, stage] = useState(0);
  const [stance, choose] = useState(0);
  const [query, update] = useState(0);
  const selection =
    "nous vous prions de nous adresser les factures de chauffage";
  const position = [
    "Vérifier que le bail commercial a été conclu ou renouvelé à compter du 5 novembre 2014 (art. R. 145-36 du Code de commerce). La date de l’annexe ne suffit pas. Conserver la preuve de la demande au bailleur.",
    "La décision concerne l’envoi des justificatifs demandés. Elle ne tranche ni la répartition à 15 % ni sa date d’effet.",
  ][stance];
  return (
    <>
      <Pane title="Word · Passage sélectionné">
        <blockquote>« {selection} »</blockquote>
        <Original
          reading={{
            matter: verriere,
            kind: "works",
            index: 0,
            quote: selection,
          }}
        >
          Ouvrir le courrier
        </Original>
        {!step ? (
          <>
            <Select
              label="Requête publique à relire"
              options={[
                "bail commercial justificatifs de charges",
                "charges locatives communication bailleur",
              ]}
              value={query}
              change={(i) => {
                check(false);
                update(i);
              }}
            />
            <Check value={checked} change={check}>
              J’ai relu la requête publique
            </Check>
            <Action disabled={!checked} run={() => stage(1)}>
              Rechercher sur Judilibre
            </Action>
          </>
        ) : (
          <>
            <p>
              Le cabinet prépare une demande de transmission des factures.
              L’arrêt traite de la manière de communiquer les justificatifs.
            </p>
            <button
              type="button"
              className="visit-link"
              onClick={() => {
                stage(0);
                check(false);
              }}
            >
              Modifier la requête
            </button>
          </>
        )}
      </Pane>
      <Pane title={step > 1 ? "Note en fin de document" : "Cour de cassation"}>
        {!step ? (
          <>
            <p>
              Avant toute recherche externe, retirez les noms, les références et
              les détails qui permettraient d’identifier le dossier par
              recoupement.
            </p>
            <small>
              La démo utilise un arrêt déjà chargé. Aucun terme n’est envoyé à
              Judilibre.
            </small>
          </>
        ) : (
          <>
            <h3>{decision.label} · § 9 · Cassation partielle</h3>
            <blockquote>« […] {quote}. »</blockquote>
            <Source url={decision.url}>Lire sur Légifrance</Source>
            {step === 1 ? (
              <>
                <small>
                  Sur demande du locataire, le bailleur doit adresser les
                  justificatifs des charges imputées si le bail relève de
                  l’article R. 145-36 du Code de commerce.
                </small>
                <Action run={() => stage(2)}>Retenir cet extrait</Action>
              </>
            ) : (
              <>
                {step === 2 && (
                  <Select
                    label="Portée de l’arrêt"
                    options={["Appuie la demande", "Situations à distinguer"]}
                    value={stance}
                    change={choose}
                  />
                )}
                <p>{position}</p>
                {step === 2 ? (
                  <Action run={() => stage(3)}>
                    Insérer en fin de document
                  </Action>
                ) : (
                  <Result>
                    Référence, extrait et commentaire ajoutés au projet fictif.
                    La sélection initiale est conservée.
                  </Result>
                )}
              </>
            )}
          </>
        )}
      </Pane>
    </>
  );
}

function Trigger() {
  const [assignee, assign] = useState(0);
  const [automatic, automate] = useState(false);
  const [complete, requireAll] = useState(false);
  const [step, stage] = useState(0);
  const finished = step === 4;
  const ready = step === 3;
  const people = ["Noé Martin", "Camille Laurent"];
  const receive = (all: boolean) =>
    stage(complete && !all ? 2 : automatic ? 4 : 3);
  return (
    <>
      <Pane title="Automatisations · Justificatifs reçus">
        <h3>Contrôler les charges de chauffage</h3>
        {!step ? (
          <>
            <Select
              label="Responsable des étapes"
              options={people}
              value={assignee}
              change={assign}
            />
            <Check value={complete} change={requireAll}>
              Attendre toutes les pièces demandées
            </Check>
            <Check value={automatic} change={automate}>
              Démarrer la procédure automatiquement
            </Check>
            <Action run={() => stage(1)}>Activer l’agent</Action>
          </>
        ) : (
          <>
            <p>
              {people[assignee]} ·{" "}
              {automatic
                ? "Démarrage automatique"
                : "Sur proposition du rapport"}
            </p>
            <small>
              {complete
                ? "L’agent attend toutes les pièces demandées."
                : "L’agent signale chaque nouveau justificatif."}
            </small>
            {step === 1 && (
              <Action run={() => receive(false)}>Recevoir les factures</Action>
            )}
            {step === 2 && (
              <Action run={() => receive(true)}>Recevoir les grilles</Action>
            )}
            {ready && <Action run={() => stage(4)}>Lancer la procédure</Action>}
            {finished && (
              <p>
                Le prochain contrôle sans nouvelle pièce ne relancera pas la
                procédure.
              </p>
            )}
          </>
        )}
      </Pane>
      <Pane
        title={finished ? "Première étape disponible" : "Suivi des demandes"}
      >
        {finished ? (
          <>
            <h3>Comparer les montants aux justificatifs</h3>
            <p>
              Vérifier les 8 000 € de dépenses annoncées, la clé retenue pour le
              local 04 et sa date d’effet. Si une grille manque encore, la
              demander avant de conclure.
            </p>
            <Result>
              Procédure ouverte et attribuée à {people[assignee]}. Les
              vérifications restent à faire.
            </Result>
          </>
        ) : (
          <>
            {verriere.requests.map((r, i) => (
              <div className="lab-entry" key={r.label}>
                <span>{r.label}</span>
                <strong>
                  {r.received
                    ? "Reçu"
                    : (i === 1 && step > 1) || (i === 0 && complete && ready)
                      ? "Reçu"
                      : "Attendu"}
                </strong>
              </div>
            ))}
            <small>
              {ready
                ? "Le rapport propose de lancer la procédure."
                : step === 2
                  ? "L’agent attend encore les grilles."
                  : step === 1
                    ? "L’annexe déjà reçue ne déclenche aucune action."
                    : "La règle suit les pièces acceptées par le cabinet. Les pièces déjà reçues servent de référence."}
            </small>
          </>
        )}
      </Pane>
    </>
  );
}

function Fees() {
  const [choice, choose] = useState(0);
  const [advance, deduct] = useState(true);
  const [partial, split] = useState(false);
  const [step, stage] = useState(0);
  const options: Treatment[] = ["charge", "gift", "defer"];
  const bill = demoBill(
    options[choice],
    advance,
    step >= 2,
    step !== 3 ? 0 : partial ? installment : "full",
  );
  const payment = bill.payments[0]?.cents ?? 0;
  return (
    <>
      <Pane title="Honoraires · Décembre 2026">
        <small>Convention fictive · 240 € TTC par heure</small>
        <div className="lab-entry">
          <span>Analyse des conclusions · 60 min</span>
          <strong>240 € TTC</strong>
        </div>
        {!step ? (
          <>
            <Select
              label="Projet de courrier · 30 min · 120 € TTC"
              options={options.map((t) => treatmentLabels[t])}
              value={choice}
              change={choose}
            />
            {choice !== 0 && (
              <small>Motif proposé · {bill.lines[1].reason}</small>
            )}
            <Check value={advance} change={deduct}>
              Imputer la provision de 100 €
            </Check>
            <Action run={() => stage(1)}>Valider la préfacturation</Action>
          </>
        ) : step === 1 ? (
          <>
            <h3>Relevé interne PF-1</h3>
            <p>
              Le cabinet émet la facture dans son logiciel de facturation.
              Réservez le CSV aux personnes habilitées à consulter ce dossier.
            </p>
            <details>
              <summary>Aperçu des lignes du CSV</summary>
              {bill.lines.map((l) => (
                <p key={l.id}>
                  {l.label} · {treatmentLabels[l.treatment]} ·{" "}
                  {l.treatment === "advance" ? "− " : ""}
                  {formatFee(l.amount)}
                </p>
              ))}
            </details>
            <p>Facture externe FAC-2026-014 · Échéance au 11 janvier 2027</p>
            <Action run={() => stage(2)}>Rattacher la facture</Action>
          </>
        ) : (
          <>
            <h3>{bill.invoice?.reference} · Virement VIR-512</h3>
            {step === 2 ? (
              <>
                <Select
                  label="Encaissement à rapprocher"
                  options={[
                    "Solde intégral · " + formatFee(bill.total),
                    "Versement partiel · 50 €",
                  ]}
                  value={partial ? 1 : 0}
                  change={(i) => split(i === 1)}
                />
                <Action run={() => stage(3)}>Enregistrer le règlement</Action>
              </>
            ) : (
              <p>
                Le règlement de {formatFee(payment)} est rapproché de la facture
                du dossier.
              </p>
            )}
          </>
        )}
      </Pane>
      <Pane title="Synthèse TTC">
        <div className="lab-entry">
          <span>Temps réel</span>
          <strong>90 min</strong>
        </div>
        <div className="lab-entry">
          <span>{step < 2 ? "Temps à facturer" : "Temps facturé"}</span>
          <strong>{choice === 0 ? 90 : 60} min</strong>
        </div>
        <div className="lab-entry">
          <span>Diligences retenues</span>
          <strong>{formatFee(bill.charges)}</strong>
        </div>
        <div className="lab-entry">
          <span>Provision imputée</span>
          <strong>
            {bill.advances ? "− " : ""}
            {formatFee(bill.advances)}
          </strong>
        </div>
        {step === 3 && (
          <div className="lab-entry">
            <span>Règlement</span>
            <strong>− {formatFee(payment)}</strong>
          </div>
        )}
        <div className="lab-entry lab-total">
          <strong>
            {step < 2 ? "Net prévisionnel" : "Solde de la facture"}
          </strong>
          <strong>{formatFee(balance(bill))}</strong>
        </div>
        {!advance && (
          <small>
            La provision reçue de 100 € reste à affecter. Le montant affiché ne
            tient pas compte de cette somme. Vérifiez son affectation avant
            toute demande de paiement.
          </small>
        )}
        {step === 3 ? (
          <Result>
            {statusOf(bill, bill.date)} ·{" "}
            {balance(bill)
              ? "Solde à vérifier avec le compte du dossier."
              : "Facture soldée dans la démo."}
          </Result>
        ) : (
          <small>
            {step === 2
              ? "Facture rattachée. Contrôlez le virement avant de le rapprocher."
              : "Cette préfacturation n’a pas valeur de facture."}
          </small>
        )}
        {step >= 1 && (
          <small>
            Avant le règlement définitif, remettez au client le compte détaillé
            du dossier, y compris les provisions et les autres sommes reçues.
          </small>
        )}
      </Pane>
    </>
  );
}

function Comparison() {
  const [choice, choose] = useState(1);
  const [step, stage] = useState(0);
  const source = instruments[choice];
  return (
    <>
      <Pane title="Non-renouvellement · Préavis">
        <small>
          Scénario fictif après la négociation. Ces actes signés sont distincts
          des deux projets de juin 2026.
        </small>
        {instruments.map((doc, i) => (
          <button
            type="button"
            className="lab-source"
            key={doc.title}
            aria-pressed={i === choice}
            onClick={() => {
              choose(i);
              stage(0);
            }}
          >
            <strong>
              {doc.title} · {doc.page}
            </strong>
            <span>
              Le préavis est de <mark>{doc.period}</mark>.
            </span>
          </button>
        ))}
        <small>Ouvrez chaque passage pour contrôler la date d’effet.</small>
      </Pane>
      <Pane
        title={
          step === 2
            ? "Projet d’obligation"
            : source.title + " · " + source.page
        }
      >
        <h3>{source.effect}</h3>
        <blockquote>
          {source.context} <mark>Le préavis est de {source.period}.</mark>
        </blockquote>
        <p>
          <strong>Motif proposé.</strong> {source.reason}
        </p>
        {!step ? (
          <Action run={() => stage(1)}>Retenir ce passage</Action>
        ) : step === 1 ? (
          <>
            <small>Choix consigné dans la simulation · Camille Laurent</small>
            <Action run={() => stage(2)}>Préparer une obligation</Action>
          </>
        ) : (
          <Result>
            Préavis de {source.period} à vérifier selon la date de notification.
            Contrôlez aussi l’échéance annuelle et les modalités de
            notification. Aucune échéance programmée.
          </Result>
        )}
      </Pane>
    </>
  );
}

function LocalSearch() {
  const [query, update] = useState(searches[0].query);
  const [semantic, toggle] = useState(true);
  const [folder, filter] = useState(searches[0].id);
  const hits = findExhibits(query, semantic, folder);
  return (
    <>
      <Pane title="Recherche dans l’espace">
        <label className="lab-field">
          Situation à retrouver
          <input
            type="search"
            maxLength={180}
            value={query}
            onChange={(e) => update(e.currentTarget.value)}
            autoComplete="off"
            spellCheck={false}
          />
        </label>
        <label className="lab-field">
          Pièces à examiner
          <select
            value={folder}
            onChange={(e) => filter(e.currentTarget.value)}
          >
            <option value="">Tous les dossiers fictifs</option>
            {matters.map((m) => (
              <option key={m.id} value={m.id}>
                {m.title}
              </option>
            ))}
          </select>
        </label>
        <Check value={semantic} change={toggle}>
          Recherche sémantique locale
        </Check>
        <small>
          Comparez les résultats avec et sans rapprochement par thème. Utilisez
          uniquement des situations fictives.
        </small>
        <h3>Autres recherches</h3>
        {searches.map(({ id, query: q }) => (
          <button
            type="button"
            className="visit-link"
            key={id}
            onClick={() => {
              update(q);
              filter(id);
              toggle(true);
            }}
          >
            {q}
            <ArrowRight size={15} aria-hidden="true" />
          </button>
        ))}
      </Pane>
      <Pane title="Passages retrouvés">
        <small role="status">
          {query.trim().length < 2
            ? "Saisissez au moins deux caractères."
            : hits.length
              ? hits.length +
                (hits.length > 1 ? " pièces proposées" : " pièce proposée")
              : "Aucun passage. Essayez une autre formulation ou activez la recherche sémantique."}
        </small>
        {hits.map(({ index, matter, title, excerpt, signals }) => (
          <div className="lab-hit" key={matter.id + index}>
            <Original reading={{ matter, kind: "pieces", index }}>
              Pièce n° {index + 1} · {title}
            </Original>
            <small>
              {matter.reference} · {signals.join(" · ")}
            </small>
            <p>{excerpt}</p>
          </div>
        ))}
        {!!hits.length && (
          <small>
            Les thèmes expliquent le rapprochement. Vérifiez le texte original
            avant d’en tirer une conclusion.
          </small>
        )}
      </Pane>
    </>
  );
}

function Mail() {
  const [mailbox, choose] = useState(0);
  const [step, stage] = useState(0);
  const mail = brumes.pieces[7];
  return (
    <>
      <Pane title={step < 3 ? "Messagerie du cabinet" : "Agenda Outlook"}>
        {!step && (
          <Choices
            title="Messagerie"
            options={["IMAP", "Outlook"]}
            value={mailbox}
            change={choose}
          />
        )}
        {step < 3 ? (
          <>
            <h3>Transports Lysandre · {mailbox ? "Outlook" : "IMAP"}</h3>
            <p>Livraison MS-417, Angers – Nantes</p>
            {!step ? (
              <>
                <small>
                  10 décembre 2026 · Copie fictive du dossier de réception
                </small>
                <Action run={() => stage(1)}>Examiner ce message</Action>
              </>
            ) : step === 1 ? (
              <>
                <blockquote>{mail.body.split("\n\n")[2]}</blockquote>
                <Action run={() => stage(2)}>Classer le message</Action>
              </>
            ) : (
              <>
                <p>
                  Message classé en pièce n° 8. Vérifiez maintenant une
                  proposition distincte de l’agenda Outlook.
                </p>
                <Action run={() => stage(3)}>
                  Comparer avec l’agenda Outlook
                </Action>
              </>
            )}
          </>
        ) : (
          <>
            <h3>Rendez-vous avec la gérante</h3>
            <p>15 décembre 2026 à 10 h · Paris</p>
            {step === 3 ? (
              <>
                <Original
                  reading={{
                    matter: brumes,
                    kind: "pieces",
                    index: 5,
                    quote: "15 décembre à 10 h",
                  }}
                >
                  Vérifier sur le calendrier de travail
                </Original>
                <Action run={() => stage(4)}>Confirmer la date</Action>
              </>
            ) : (
              <small>
                La copie reste dans le dossier. Aucune modification du
                calendrier externe.
              </small>
            )}
          </>
        )}
      </Pane>
      <Pane title={step >= 3 ? "Échéance du dossier" : "Dossier proposé"}>
        <h3>{brumes.title}</h3>
        {step < 3 ? (
          <>
            <p>
              Le numéro de commande MS-417 figure sur le bon signé et dans le
              courriel.
            </p>
            {step === 1 && (
              <Original
                reading={{
                  matter: brumes,
                  kind: "pieces",
                  index: 0,
                  quote: "Commande MS-417",
                }}
              >
                Voir le bon de commande
              </Original>
            )}
            <small>
              Le verso du bon manque. Avant de classer le courriel, contrôlez
              l’expéditeur, les pièces jointes et les personnes ayant accès au
              dossier.
            </small>
          </>
        ) : (
          <>
            <blockquote>
              « 15 décembre à 10 h · Rendez-vous avec la gérante du restaurant.
              »
            </blockquote>
            <small>Pièce n° 6 · Calendrier de travail</small>
            {step === 4 ? (
              <Result>
                Date confirmée pour le 15 décembre. Le message et l’échéance
                sont visibles dans le dossier fictif.
              </Result>
            ) : (
              <p>
                Vérifiez la date et l’heure du rendez-vous interne sur la pièce
                n° 6. Aucun délai de procédure n’est calculé.
              </p>
            )}
          </>
        )}
      </Pane>
    </>
  );
}

function Signature() {
  const [step, stage] = useState(0);
  const [verified, check] = useState(false);
  const [consent, agree] = useState(false);
  const [modified, alter] = useState(false);
  return (
    <>
      <Pane
        title={
          step === 1 ? "Espace client · Demande reçue" : "Demande de signature"
        }
      >
        <h3>Demande de justificatifs · Version 1</h3>
        {!step ? (
          <>
            <p>
              Vérifiez l’identité et les pouvoirs de la signataire. Comparez le
              PDF simplifié au document Word et contrôlez que le procédé
              convient à l’acte.
            </p>
            <Check value={verified} change={check}>
              J’ai vérifié le PDF fictif
            </Check>
            <Action disabled={!verified} run={() => stage(1)}>
              Publier la demande
            </Action>
          </>
        ) : step === 1 ? (
          <>
            <p>
              La gérante fictive accède au document avec son lien et son code,
              télécharge et relit le PDF, puis déclare son nom, Maya Leroy.
            </p>
            <Check value={consent} change={agree}>
              Consentement de la signataire fictive
            </Check>
            <div className="lab-row">
              <Action run={() => stage(2)} disabled={!consent}>
                Simuler la signature
              </Action>
              <button
                type="button"
                className="visit-link"
                onClick={() => stage(-1)}
              >
                Refuser la demande
              </button>
            </div>
          </>
        ) : step === -1 ? (
          <Result>Demande refusée. Aucune preuve de signature générée.</Result>
        ) : (
          <>
            <p>
              Conservez le PDF et sa preuve JSON détachée. Vérifiez aussi leur
              référence et leurs empreintes dans l’historique du cabinet.
            </p>
            <Choices
              title="PDF à vérifier"
              options={["Version d’origine", "Copie modifiée"]}
              value={modified ? 1 : 0}
              change={(i) => {
                alter(i === 1);
                stage(2);
              }}
            />
            <Action run={() => stage(3)}>Vérifier la preuve</Action>
            {step === 3 && (
              <Result warning={modified}>
                {modified
                  ? "Échec simulé. Le montant diffère du document de référence."
                  : "Contrôle simulé réussi. L’empreinte du PDF correspond à celle inscrite dans la preuve."}
              </Result>
            )}
          </>
        )}
      </Pane>
      <Pane
        title={step < 2 ? "Aperçu du PDF fictif" : "PDF et preuve détachée"}
      >
        <small>Librairie La Verrière · Document de démonstration</small>
        <blockquote>
          Au nom de La Verrière, je mandate le Cabinet des Alizés pour demander
          au bailleur les justificatifs de chauffage du local 04, de juillet à
          novembre 2026. Le relevé du gestionnaire indique{" "}
          <mark>{modified ? "1 500" : "1 200"} €</mark>. Ce mandat n’autorise ni
          à reconnaître une dette ni à transiger.
        </blockquote>
        {step >= 2 && (
          <div className="lab-note">
            <small>
              Empreinte fictive du PDF · {modified ? "b56f…11d3" : "af83…76ac"}
            </small>
            <strong>Preuve JSON · Version 1</strong>
            <p>
              Nom déclaré · Maya Leroy
              <br />
              Empreinte de référence · af83…76ac
            </p>
          </div>
        )}
        <small>
          Aucune signature réelle dans cette simulation. Le procédé simple
          présenté ici ne vérifie ni l’identité civile ni les pouvoirs. Il ne
          bénéficie pas de la présomption de fiabilité attachée à la signature
          qualifiée. En cas de contestation, le juge apprécie les éléments de
          preuve produits.
        </small>
      </Pane>
    </>
  );
}

function Citation() {
  const [index, select] = useState(0);
  const [step, stage] = useState(0);
  const [checked, check] = useState(false);
  const [reviewed, review] = useState(false);
  const [include, cite] = useState(true);
  const source = publications[index];
  return (
    <>
      <Pane title="Sources juridiques">
        <Choices
          title="Fonds public"
          options={publications.map((p) => p.fund)}
          value={index}
          change={(i) => {
            select(i);
            stage(0);
            check(false);
            review(false);
            cite(true);
          }}
        />
        <div className="lab-note">
          <strong>Requête publique</strong>
          <p>{source.search}</p>
        </div>
        {!step ? (
          <>
            <Check value={checked} change={check}>
              J’ai relu la requête publique
            </Check>
            <Action disabled={!checked} run={() => stage(1)}>
              Rechercher
            </Action>
            <small>
              Un résultat par portail est préchargé. La démo ne transmet aucune
              requête.
            </small>
          </>
        ) : step === 1 ? (
          <>
            {source.text && (
              <Check value={include} change={cite}>
                Joindre l’extrait à la citation
              </Check>
            )}
            <Check value={reviewed} change={review}>
              J’ai vérifié la référence et sa version
            </Check>
            <Action disabled={!reviewed} run={() => stage(2)}>
              Créer le document de citation
            </Action>
          </>
        ) : (
          <Result>
            Document créé dans le projet Rivage avec la référence
            {source.text && include ? " et l’extrait" : " seule"}.
          </Result>
        )}
      </Pane>
      <Pane
        title={
          step === 2
            ? "Document de citation"
            : step
              ? "Résultat de la recherche"
              : "Point à vérifier"
        }
      >
        {!step ? (
          <p>{source.question}</p>
        ) : (
          <>
            <h3>{source.title}</h3>
            <small>{source.reference}</small>
            {source.text && (step === 1 || include) && (
              <blockquote>« […] {source.text} […] »</blockquote>
            )}
            <p>{source.context}</p>
            {step === 2 && <small>Consultation fictive · {consultedAt}</small>}
            <Source url={source.url}>Consulter sur {source.fund}</Source>
          </>
        )}
      </Pane>
    </>
  );
}

function Agent() {
  const [category, choose] = useState(0);
  const [period, schedule] = useState(0);
  const [step, stage] = useState(0);
  const items =
    category === 0
      ? brumes.requests.filter((r) => !r.received).map((r) => r.label)
      : brumes.deadlines.map((d) => formatDay(d.date) + " · " + d.title);
  const instruction =
    category === 0
      ? "Vérifier les {{nombre}} justificatifs manquants pour {{client}} et identifier qui relancer."
      : "Revoir les {{nombre}} échéances pour {{client}} et préparer les prochaines actions.";
  const topic = ["Justificatifs manquants", "Échéances non traitées"][category];
  return (
    <>
      <Pane title="Automatisations · Agent personnel">
        {!step ? (
          <>
            <Select
              label="Contrôle"
              options={["Justificatifs manquants", "Échéances non traitées"]}
              value={category}
              change={choose}
            />
            <Select
              label="Fréquence"
              options={["Tous les jours", "Chaque semaine"]}
              value={period}
              change={schedule}
            />
            <div className="lab-note">
              <strong>Consigne du cabinet</strong>
              <p>{instruction}</p>
            </div>
            <Action run={() => stage(1)}>Activer l’agent</Action>
          </>
        ) : (
          <>
            <h3>{topic}</h3>
            <p>
              Prochain contrôle simulé le {period ? "19" : "13"} décembre 2026 à
              9 h.
            </p>
            <small>
              Le contrôle repose sur les critères du dossier. La consigne figure
              en tête du rapport. Aucun assistant externe n’est sollicité.
            </small>
            {step === 1 ? (
              <Action run={() => stage(2)}>Analyser maintenant</Action>
            ) : step === 2 ? (
              <Action run={() => stage(3)}>Créer un projet de note</Action>
            ) : (
              <Result>
                Projet de note préparé dans la simulation. Aucune relance
                envoyée.
              </Result>
            )}
          </>
        )}
      </Pane>
      <Pane
        title={
          step === 3
            ? "Projet de note"
            : step === 2
              ? "Rapport du 12 décembre"
              : "Suivi du dossier"
        }
      >
        {step < 2 ? (
          <>
            <h3>
              {brumes.reference} · {brumes.client}
            </h3>
            <p>
              Le rapport recense les éléments qui correspondent au contrôle
              choisi.
            </p>
            <small>
              La démo permet un contrôle immédiat, sans tâche en arrière-plan.
              Dans le cabinet, le serveur doit fonctionner. Vérifiez les
              échéances sans attendre le rapport.
            </small>
          </>
        ) : (
          <>
            <p>
              {instruction
                .replace("{{nombre}}", String(items.length))
                .replace("{{client}}", brumes.client)}
            </p>
            <ul>
              {items.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
            <small>
              {category === 0
                ? "Distinguez les pièces à demander à la cliente du verso du bon détenu par le transporteur. Adressez à chacun sa seule demande."
                : "Ces dates sont des repères internes. Contrôlez séparément les délais de procédure sur les actes."}
            </small>
          </>
        )}
      </Pane>
    </>
  );
}

const panels: Record<JourneySlug, ComponentType> = {
  negociation: Negotiation,
  questionnaire: ClientForm,
  "jurisprudence-word": CaseLaw,
  declencheurs: Trigger,
  prefacturation: Fees,
  comparaison: Comparison,
  "recherche-locale": LocalSearch,
  connecteurs: Mail,
  "signature-simple": Signature,
  publications: Citation,
  agents: Agent,
};
export default function Journey({ slug }: { slug: JourneySlug }) {
  const Panel = panels[slug];
  return (
    <div
      className="visit-lab"
      onClick={(event) => {
        const trigger = (event.target as Element).closest(
          "button.visit-action,button.visit-link",
        );
        if (!trigger || trigger.hasAttribute("aria-haspopup")) return;
        const lab = event.currentTarget;
        // A step can replace its control (including Pause and Refuse), or
        // insert a long excerpt immediately above a still-focused button.
        requestAnimationFrame(() => {
          if (!lab.isConnected) return;
          const focused = document.activeElement;
          if (
            focused !== document.body &&
            focused !== trigger &&
            focused !== lab.closest("main")
          )
            return;
          const result = lab.querySelector<HTMLElement>(".lab-result");
          const destination =
            result ??
            (trigger.isConnected
              ? (trigger as HTMLElement)
              : lab
                  .querySelector(".visit-action")
                  ?.closest(".lab-pane")
                  ?.querySelector("h2"));
          if (!destination) return;
          destination.focus({ preventScroll: true });
          destination.scrollIntoView({ block: "nearest" });
        });
      }}
    >
      <Panel />
    </div>
  );
}
