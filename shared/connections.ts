export type MailSource = "imap" | "outlook";
export type ConnectionState = {
  hosts: string[];
  imap?: { host: string; login: string; folder: string; revision: string };
  microsoft: boolean;
  outlook?: { mail: boolean; calendar: boolean; revision: string };
};
export type MailPreview = {
  id: string;
  from: string;
  subject: string;
  date: string;
  size?: number;
};
export type CalendarPreview = {
  id: string;
  date: string;
  label: string;
  time: string;
  localId?: string;
  calendar: string;
};
