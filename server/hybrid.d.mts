import type { Readable, Writable } from "node:stream";

type Version = {
  version: 1;
  suite: "MLKEM1024-P384/HKDF-SHA384/AES-256-GCM";
};
export type Recipient = Version & { id: string; publicKey: string };
export type Recovery = Version & {
  recipient: Recipient;
  privateKey: string;
  authKey: string;
};
export type Envelope = Version & {
  recipientId: string;
  encapsulation: string;
  ciphertext: string;
};
export type ArchiveMetadata = {
  createdAt: string;
  recipientId: string;
  bytes: number;
};
export function generateRecovery(): Promise<{
  recipient: Recipient;
  recovery: Recovery;
  authKey: Buffer;
}>;
export function validateRecipient(recipient: unknown): Promise<void>;
export function validateRecovery(recovery: unknown): Promise<void>;
export function sealKey(
  key: Buffer,
  recipient: Recipient,
  purpose: string,
): Promise<Envelope>;
export function openKey(
  envelope: Envelope,
  recovery: Recovery,
  purpose: string,
): Promise<Buffer>;
export function encryptArchive(
  input: Readable,
  output: Writable,
  recipient: Recipient,
  authKey: Buffer,
): Promise<ArchiveMetadata>;
/** Write only to a private temporary file. Discard its contents on rejection. */
export function decryptArchive(
  input: Readable,
  output: Writable,
  recovery: Recovery,
): Promise<ArchiveMetadata>;
