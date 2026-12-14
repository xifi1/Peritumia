import { useEffect, useRef, useState } from "react";
import { portalMessageDraft } from "./portalMessageDraft";
import { api } from "./api";
import { downloadBlob } from "./download";
import { titleOf, when } from "./PortalShared";
import type { PortalDocument } from "../shared/client-portal";
import {
  signedPayload,
  signatureConsent,
  type SignatureState,
  type SignatureProof,
} from "../shared/signature";

const params = { name: "ECDSA", namedCurve: "P-256" };
const algorithm = { name: "ECDSA", hash: "SHA-256" };
const base64 = (bytes: ArrayBuffer) =>
  btoa(String.fromCharCode(...new Uint8Array(bytes)));
const decode = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
function subtle() {
  if (!window.crypto?.subtle)
    throw new Error(
      "La signature et sa vérification nécessitent une connexion HTTPS ou locale.",
    );
  return window.crypto.subtle;
}
async function hash(pdf: Blob) {
  const digest = await subtle().digest("SHA-256", await pdf.arrayBuffer());
  return Array.from(new Uint8Array(digest), (n) =>
    n.toString(16).padStart(2, "0"),
  ).join("");
}
async function verify(pdf: File, json: File) {
  if (pdf.size > 20 * 1024 * 1024 || json.size > 16000) throw new Error();
  const proof: SignatureProof = JSON.parse(await json.text());
  const data = JSON.parse(proof.payload);
  if (
    !data.signer ||
    !data.title ||
    !data.request ||
    !data.version ||
    proof.payload !==
      signedPayload({ ...data, id: data.request }, data.signer) ||
    data.pdfHash !== (await hash(pdf))
  )
    throw new Error();
  const key = await subtle().importKey(
    "spki",
    decode(proof.publicKey),
    params,
    false,
    ["verify"],
  );
  if (
    !(await subtle().verify(
      algorithm,
      key,
      decode(proof.signature),
      new TextEncoder().encode(proof.payload),
    ))
  )
    throw new Error();
  return data;
}

export function SignatureVerifier({
  signatures,
}: {
  signatures: SignatureState[];
}) {
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  return (
    <details>
      <summary>Vérifier un PDF et sa preuve de signature</summary>
      <form
        className="portal-fields"
        onChange={() => setMessage("")}
        onSubmit={async (e) => {
          e.preventDefault();
          const f = new FormData(e.currentTarget);
          setBusy(true);
          try {
            const file = f.get("proof") as File;
            const d = await verify(f.get("pdf") as File, file);
            const archived = signatures.find((s) => s.id === d.request);
            if (
              archived &&
              (!archived.proofHash || archived.proofHash !== (await hash(file)))
            ) {
              setMessage(
                "La preuve diffère de celle conservée dans cet espace. Contrôlez les fichiers auprès du cabinet.",
              );
              return;
            }
            setMessage(
              (archived
                ? "PDF et signature concordants avec la preuve de cet espace · "
                : "PDF et signature concordants avec la clé fournie. Référence inconnue de cet espace · ") +
                d.title +
                " · v" +
                d.number +
                " · nom déclaré · " +
                d.signer +
                ". Référence " +
                d.request +
                ".",
            );
          } catch {
            setMessage(
              "Vérification impossible. Contrôlez les deux fichiers et utilisez une connexion HTTPS ou locale.",
            );
          } finally {
            setBusy(false);
          }
        }}
      >
        <p>
          Contrôle local de l’empreinte et de la signature détachée. Le nom est
          déclaré par le signataire. Ni son identité ni l’heure du serveur ne
          sont certifiées. Comparez la référence avec votre historique.
        </p>
        <label>
          PDF d’origine
          <input
            name="pdf"
            type="file"
            accept=".pdf"
            required
            disabled={busy}
          />
        </label>
        <label>
          Preuve JSON
          <input
            name="proof"
            type="file"
            accept=".json"
            required
            disabled={busy}
          />
        </label>
        <div>
          <button className="secondary" disabled={busy}>
            {busy ? "Vérification…" : "Vérifier les deux fichiers"}
          </button>
        </div>
        {message && <p role="status">{message}</p>}
      </form>
    </details>
  );
}
type Props = { doc: PortalDocument; state?: SignatureState; disabled: boolean };
export function RequestSignature({
  doc,
  state,
  disabled,
  path,
  active,
  canTrack,
  reload,
}: Props & {
  path: string;
  active: boolean;
  canTrack: boolean;
  reload: () => void;
}) {
  const [preview, setPreview] = useState("");
  const [confirmed, setConfirmed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  if (!state && !active) return null;
  const url = path + "/signatures/" + doc.id;
  async function run(
    action: "preview" | "pdf" | "proof" | "request" | "track",
  ) {
    setBusy(true);
    setError("");
    try {
      if (action === "request" || action === "track") {
        if (action === "request")
          await api(url, { pdfHash: preview, confirmed });
        else await api(url + "/track", {});
        reload();
      } else {
        const r = await fetch("/api" + url + "/" + action, {
          headers: { "x-peritumia-client": "local" },
          cache: "no-store",
        });
        if (!r.ok)
          throw new Error(
            (await r.json()).error || "Téléchargement indisponible.",
          );
        const blob = await r.blob();
        if (action === "preview") {
          setPreview(await hash(blob));
          setConfirmed(false);
        }
        downloadBlob(
          blob,
          action === "proof"
            ? "preuve.json"
            : action === "preview"
              ? "a-verifier.pdf"
              : "document.pdf",
        );
      }
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <details open={!!state}>
      <summary>
        {state?.signedAt
          ? "Signé"
          : state?.refusedAt
            ? "Signature refusée"
            : state
              ? "Signature en attente"
              : "Demander une signature"}{" "}
        · {titleOf(doc)}
      </summary>
      <fieldset className="portal-fields" disabled={disabled || busy}>
        {state ? (
          <Status state={state} />
        ) : (
          <>
            <p>
              Peritumia crée un PDF à partir du texte de cette version Word,
              avec une mise en page simplifiée. Vérifiez le contenu complet
              avant de le proposer au destinataire de cet espace.
            </p>
            <small>
              Signature électronique simple avec preuve détachée. L’identité est
              déclarative. Aucun certificat qualifié ni horodatage de confiance.
            </small>
            <div>
              <button className="secondary" onClick={() => void run("preview")}>
                Télécharger le PDF à vérifier
              </button>
            </div>
            {preview && (
              <>
                <small>Empreinte SHA-256 · {preview}</small>
                <label className="portal-check">
                  <input
                    type="checkbox"
                    checked={confirmed}
                    onChange={(e) => setConfirmed(e.target.checked)}
                  />
                  J’ai vérifié le PDF et je confirme sa conformité à la version
                  définitive.
                </label>
                <div>
                  <button
                    className="primary"
                    disabled={!confirmed}
                    onClick={() => void run("request")}
                  >
                    Publier la demande de signature
                  </button>
                </div>
              </>
            )}
          </>
        )}
        {state && !state.refusedAt && (
          <div className="portal-buttons">
            <button className="secondary" onClick={() => void run("pdf")}>
              Télécharger le PDF
            </button>
            {state.signedAt && (
              <button className="secondary" onClick={() => void run("proof")}>
                Preuve de signature
              </button>
            )}
            {state.signedAt && !state.tracked && canTrack && (
              <button className="primary" onClick={() => void run("track")}>
                Ajouter aux contrats signés
              </button>
            )}
            {state.tracked && (
              <strong role="status">
                Suivi ajouté aux contrats signés du dossier.
              </strong>
            )}
          </div>
        )}
        {error && (
          <p role="alert" className="workflow-error">
            {error}
          </p>
        )}
      </fieldset>
    </details>
  );
}
function Status({ state: s }: { state: SignatureState }) {
  return (
    <div>
      {s.refusedAt ? (
        <strong>Refus enregistré le {when(s.refusedAt)}.</strong>
      ) : s.signedAt ? (
        <p role="status">
          <strong>Signature reçue le {when(s.signedAt)}.</strong> Nom déclaré ·{" "}
          {s.signer}. Conservez le PDF et sa preuve JSON ensemble. La signature
          est détachée du fichier.
        </p>
      ) : (
        <strong>Signature demandée le {when(s.requestedAt)}.</strong>
      )}
      <details
        className="portal-signature-hashes"
        open={!s.signedAt && !s.refusedAt}
      >
        <summary>Référence et empreintes SHA-256</summary>
        <small>Demande · {s.id}</small>
        <small>PDF · {s.pdfHash}</small>
        {s.proofHash && <small>Preuve JSON · {s.proofHash}</small>}
      </details>
    </div>
  );
}
export function SignDocument({
  state: s,
  token,
  expiresAt,
  clearSigners,
  disabled,
  perform,
}: {
  state: SignatureState;
  token: string;
  expiresAt: string;
  clearSigners: Set<() => void>;
  disabled: boolean;
  perform: (
    path: string,
    callback: (r: Response, signal: AbortSignal) => Promise<void>,
    body?: unknown,
  ) => Promise<void>;
}) {
  const [checked, setChecked] = useState(false);
  const [consent, setConsent] = useState(false);
  const [signer, setSigner] = useState("");
  const [working, setWorking] = useState(false);
  const [error, setError] = useState("");
  const path = "/signatures/" + s.version;
  const [draftStatus, setDraftStatus] = useState("");
  const draft = useRef<Awaited<ReturnType<typeof portalMessageDraft>> | null>(
    null,
  );
  const mounted = useRef(false);
  const edited = useRef(false);
  useEffect(() => {
    let active = true;
    mounted.current = true;
    const clear = () => {
      try {
        draft.current?.clear();
      } catch {
        /* The ciphertext expires locally. */
      }
    };
    clearSigners.add(clear);
    // Scope the encrypted tab draft to the request. Never retain the PDF
    // acknowledgement, consent, signature or private key in browser storage.
    void portalMessageDraft(token + ":signature:" + s.id)
      .then(async (local) => {
        if (!active) return;
        draft.current = local;
        if (s.signedAt || s.refusedAt) return clear();
        const saved = await local.read();
        if (active && saved && !edited.current) {
          setSigner(saved.message);
          setDraftStatus(
            "Nom repris dans cet onglet. Relisez le PDF avant de signer.",
          );
        }
      })
      .catch(() => {
        if (active)
          setDraftStatus(
            "Enregistrement du nom indisponible sur ce navigateur.",
          );
      });
    return () => {
      active = false;
      mounted.current = false;
      clearSigners.delete(clear);
    };
  }, [token, s.id, s.signedAt, s.refusedAt, clearSigners]);
  function editSigner(value: string) {
    edited.current = true;
    setSigner(value);
    setConsent(false);
    const local = draft.current;
    if (!local) return;
    setDraftStatus("Enregistrement…");
    void local
      .save({ message: value, target: s.id, nonce: "" }, expiresAt)
      .then((saved) => {
        if (saved)
          setDraftStatus(
            "Nom chiffré dans cet onglet. Le consentement reste à confirmer.",
          );
      })
      .catch(() =>
        setDraftStatus("Enregistrement du nom indisponible sur ce navigateur."),
      );
  }
  async function sign() {
    if (!checked || !consent || signer.trim().length < 2) return;
    if (!confirm("Signer ce PDF en votre nom ? Cette action est définitive."))
      return;
    setWorking(true);
    setError("");
    try {
      const pair = await subtle().generateKey(params, false, [
        "sign",
        "verify",
      ]);
      const payload = signedPayload(s, signer.trim());
      const publicKey = base64(
        await subtle().exportKey("spki", pair.publicKey),
      );
      const signature = base64(
        await subtle().sign(
          algorithm,
          pair.privateKey,
          new TextEncoder().encode(payload),
        ),
      );
      if (!mounted.current) return;
      await perform(path, async () => {}, {
        request: s.id,
        consent: true,
        signer: signer.trim(),
        publicKey,
        signature,
      });
    } catch {
      setError(
        "Signature indisponible dans ce navigateur. Utilisez une connexion HTTPS ou locale.",
      );
    } finally {
      setWorking(false);
    }
  }
  return (
    <fieldset
      className="portal-fields portal-signature"
      disabled={disabled || working}
    >
      <legend>Signature électronique simple</legend>
      <Status state={s} />
      {!s.refusedAt && (
        <div className="portal-buttons">
          <button
            onClick={() =>
              void perform(path + "/pdf", async (r, signal) => {
                const pdf = await r.blob();
                if ((await hash(pdf)) !== s.pdfHash)
                  throw new Error(
                    "L’empreinte du PDF a changé. Contactez le cabinet.",
                  );
                if (signal.aborted) return;
                downloadBlob(pdf, "document.pdf");
                setChecked(true);
              })
            }
          >
            {s.signedAt ? "Télécharger le PDF" : "Télécharger le PDF à signer"}
          </button>
          {s.signedAt && (
            <button
              onClick={() =>
                void perform(path + "/proof", async (r) =>
                  downloadBlob(await r.blob(), "preuve.json"),
                )
              }
            >
              Télécharger la preuve
            </button>
          )}
        </div>
      )}
      {!s.signedAt && !s.refusedAt && (
        <>
          <p>
            La signature concerne le PDF ci-dessus, recomposé à partir du texte
            Word. Lisez-le en entier. Votre navigateur crée une clé pour cette
            signature. Le cabinet conserve votre nom déclaré, la signature, la
            clé publique et l’heure de réception. L’identité et l’heure ne sont
            pas certifiées.
          </p>
          {checked && (
            <>
              <label>
                Vos prénom et nom
                <input
                  autoComplete="name"
                  maxLength={130}
                  value={signer}
                  onChange={(e) => editSigner(e.target.value)}
                />
              </label>
              {draftStatus && <small role="status">{draftStatus}</small>}
              <label className="portal-check">
                <input
                  type="checkbox"
                  checked={consent}
                  onChange={(e) => setConsent(e.target.checked)}
                />
                {signatureConsent}
              </label>
            </>
          )}
          <div className="portal-buttons">
            {checked && (
              <button
                className="primary"
                disabled={!consent || signer.trim().length < 2}
                onClick={() => void sign()}
              >
                Signer ce PDF
              </button>
            )}
            <button
              onClick={() => {
                if (
                  confirm("Refuser définitivement cette demande de signature ?")
                )
                  void perform(path, async () => {}, {
                    request: s.id,
                    refuse: true,
                  });
              }}
            >
              Refuser la signature
            </button>
          </div>
        </>
      )}
      {error && <p role="alert">{error}</p>}
    </fieldset>
  );
}
