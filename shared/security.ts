// Public metadata only. Never return the storage manifest or a key envelope.
export type StorageStatus = {
  encrypted: boolean;
  engine: string;
  profile: string;
  recoveryId: string;
  initializedAt: string;
  rotatedAt: string;
  mode: "automatic" | "manual" | "test";
};
