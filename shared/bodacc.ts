export const bodaccFamilies = {
  collective: "Procédure collective",
  radiation: "Radiation",
  modification: "Modification",
  conciliation: "Conciliation",
  retablissement_professionnel: "Rétablissement professionnel",
  dpc: "Dépôt des comptes",
  vente: "Vente ou cession",
  creation: "Création",
  immatriculation: "Immatriculation",
  divers: "Annonce diverse",
} as const;
export type BodaccFamily = keyof typeof bodaccFamilies;
export type BodaccFilters = {
  family?: BodaccFamily;
  from?: string;
  to?: string;
};
export type BodaccNotice = {
  id: string;
  family: string;
  title: string;
  type: string;
  published: string;
  eventDate?: string;
  court?: string;
  url: string;
  multiCompany: boolean;
  firstSeen: string;
  lastSeen: string;
  readAt: string | null;
  revision: number;
};
export type BodaccSummary = {
  count: number;
  unread: number;
  lastCheckedAt?: string;
  notices: BodaccNotice[];
};
export type BodaccCheck = {
  id: string;
  checkedAt: string;
  filters: BodaccFilters;
  page: number;
  total: number;
  received: number;
  added: number;
  changed: number;
  ignored: number;
  hasMore: boolean;
};
export type BodaccItem = BodaccNotice & {
  fresh?: boolean;
  changed?: boolean;
  historical?: boolean;
};
export type BodaccBoard = {
  companyId: string;
  count: number;
  unread: number;
  last?: BodaccCheck;
  checks: BodaccCheck[];
  checkCount: number;
  historyPage: number;
  selected?: BodaccCheck;
  unreadOnly: boolean;
  page: number;
  filteredCount: number;
  items: BodaccItem[];
};
export const bodaccPageSize = 20;
export const bodaccHistorySize = 5;
export const bodaccMaxPage = 498;
export const bodaccSource =
  "https://bodacc-datadila.opendatasoft.com/explore/dataset/annonces-commerciales/information/";
export function bodaccDate(value: string) {
  return value.split("-").reverse().join("/");
}
export function bodaccCriteria(filters: BodaccFilters) {
  return [
    filters.family ? bodaccFamilies[filters.family] : "Toutes les familles",
    filters.from && "depuis le " + bodaccDate(filters.from),
    filters.to && "jusqu’au " + bodaccDate(filters.to),
  ]
    .filter(Boolean)
    .join(" · ");
}
