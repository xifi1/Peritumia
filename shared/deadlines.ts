export type DeadlineInput = {
  title: string;
  dueDate: string;
  assigneeId: string;
  pieceId: string | null;
  page: number | null;
  reminderDays: number | null;
  completed: boolean;
};

export type Deadline = DeadlineInput & {
  id: string;
  revision: number;
  matterId: string;
  matterTitle: string;
  calendarCode?: string;
  assigneeName: string;
  sourceLabel: string;
  hearingDate?: string;
  hearingSource?: { draftId: string; versionId: string };
  remindOn: string | null;
};

export type DeadlineMembers = {
  currentUserId: string;
  members: { id: string; name: string }[];
};

export function reminderDate(dueDate: string, days: number | null) {
  if (days === null) return null;
  const date = new Date(dueDate + "T00:00:00Z");
  date.setUTCDate(date.getUTCDate() - days);
  return date.toISOString().slice(0, 10);
}
