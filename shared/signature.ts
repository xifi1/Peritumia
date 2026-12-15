export type SignatureRequest = {
  id: string;
  version: string;
  number: number;
  title: string;
  sourceHash: string;
  pdfHash: string;
  requestedAt: string;
};
export type SignatureState = SignatureRequest & {
  signedAt?: string;
  proofHash?: string;
  refusedAt?: string;
  signer?: string;
  tracked?: boolean;
};
export const signatureConsent =
  "J’ai lu le PDF identifié par cette empreinte et je le signe électroniquement en mon nom.";
export const signatureAlgorithm = "ECDSA-P256-SHA256-P1363";

export function signedPayload(request: SignatureRequest, signer: string) {
  return JSON.stringify({
    format: "Peritumia/1",
    algorithm: signatureAlgorithm,
    request: request.id,
    version: request.version,
    number: request.number,
    title: request.title,
    requestedAt: request.requestedAt,
    sourceHash: request.sourceHash,
    pdfHash: request.pdfHash,
    signer,
    consent: signatureConsent,
  });
}
export type SignatureProof = {
  payload: string;
  publicKey: string;
  signature: string;
  receivedAt: string;
};

// Require the canonical consent text and all fields even when the proof is
// checked locally without access to the issuing cabinet.
export function readSignatureProof(proof: SignatureProof) {
  const data = JSON.parse(proof.payload);
  const digest = (v: unknown) =>
    typeof v === "string" && /^[a-f0-9]{64}$/.test(v);
  const uuid = (v: unknown) =>
    typeof v === "string" &&
    /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(v);
  const date = (v: unknown) =>
    typeof v === "string" &&
    Number.isFinite(Date.parse(v)) &&
    new Date(v).toISOString() === v;
  if (
    !uuid(data.request) ||
    !uuid(data.version) ||
    !Number.isSafeInteger(data.number) ||
    data.number < 1 ||
    typeof data.title !== "string" ||
    !data.title.trim() ||
    !date(data.requestedAt) ||
    !date(proof.receivedAt) ||
    !digest(data.sourceHash) ||
    !digest(data.pdfHash) ||
    typeof data.signer !== "string" ||
    data.signer.trim() !== data.signer ||
    data.signer.length < 2 ||
    data.signer.length > 130 ||
    /\p{C}/u.test(data.signer) ||
    typeof proof.publicKey !== "string" ||
    !/^[\w+/]{122}==$/.test(proof.publicKey) ||
    typeof proof.signature !== "string" ||
    !/^[\w+/]{86}==$/.test(proof.signature) ||
    proof.payload !== signedPayload({ ...data, id: data.request }, data.signer)
  )
    throw new Error("Preuve de signature incomplète ou incohérente.");
  return data as Omit<SignatureRequest, "id"> & {
    request: string;
    signer: string;
  };
}
