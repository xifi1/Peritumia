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
