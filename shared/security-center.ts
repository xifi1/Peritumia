import type { Provider } from "./providers";
export const labels = {
  login: "Connexion",
  logout: "Déconnexion",
  recovery: "Récupération du compte",
  password: "Changement de mot de passe",
  enroll: "Ajout d’une clé d’accès",
  removeKey: "Retrait d’une clé d’accès",
  reauth: "Nouvelle vérification d’identité",
  revoke: "Révocation de session",
  role: "Modification des droits",
  membership: "Membres et invitations",
  scan: "Contrôle d’une pièce",
  policy: "Règles d’un dossier",
  share: "Création d’un partage",
  unshare: "Révocation de partage",
  export: "Autorisation d’export",
  ai: "Transmission IA",
  aiDenied: "Envoi IA bloqué",
  provider: "Configuration d’une connexion",
  pause: "Suspension des envois IA",
  resume: "Réactivation des envois IA",
  incident: "Révocation des liens et invitations",
  control: "Suivi des contrôles",
  report: "Export de la revue de sécurité",
  error: "Erreur interne",
  acknowledge: "Prise en charge d’une alerte",
  denied: "Accès refusé",
  deletion: "Suppression de dossier",
} as const;
export type SecurityKind = keyof typeof labels;
export type LogEntry = {
  id: number;
  at: string;
  event: SecurityKind;
  actor: string;
  outcome: "success" | "failure";
  alert: boolean;
  reference?: string;
  transmission?: {
    provider: Provider;
    model: string;
    references: string[];
    mode: "apiKey" | "oauth";
  };
  hash: string;
  previous: string;
};
export const checks = {
  pending: "À vérifier",
  active: "En cours",
  verified: "Vérifié",
  excepted: "Dérogation documentée",
} as const;
export type ControlStatus = keyof typeof checks;
export type Assessment = {
  id: string;
  state: ControlStatus;
  owner: string;
  evidence: string;
  due: string;
  updated: string;
};
export type BackupHealth = {
  lastBackupAt?: string;
  lastRestoreAt?: string;
  lastVerifiedAt?: string;
  lastFailureAt?: string;
  state: "unknown" | "stale" | "recent" | "failure";
  hours: number;
};
export type Center = {
  roster?: { name: string; role: string; actor: string; enrolled: boolean }[];
  coverage: {
    members: number;
    enrolled: number;
    admins: number;
    securedAdmins: number;
  };
  events: LogEntry[];
  intact: boolean;
  alerts: number;
  acknowledged: number;
  checks: Assessment[];
  backup: BackupHealth;
  paused: boolean;
  revision: number;
  documents: {
    scanner: string;
    worker: string;
    lastCheck: number | null;
    lastResult: string | null;
  };
  providers: Provider[];
  blocked: Provider[];
  csp: "report" | "enforce";
  issuedAt: string;
};
