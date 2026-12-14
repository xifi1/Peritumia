import { currentAccess } from "./access";
import { db } from "./store";

// The provider's calendar and event identifiers are never stored in clear text.
// Imports and exports share the same unique association in this matter.
db.exec(`CREATE TABLE IF NOT EXISTS outlook_links(
 workspace TEXT NOT NULL,actor TEXT NOT NULL,mid TEXT NOT NULL,calendar TEXT NOT NULL,
 deadline TEXT NOT NULL,external TEXT NOT NULL,
 PRIMARY KEY(workspace,actor,mid,calendar,deadline),
 UNIQUE(workspace,actor,mid,calendar,external),
 FOREIGN KEY(mid,deadline) REFERENCES matter_deadlines(matter_id,id) ON DELETE CASCADE
);`);
export function outlookLinks(mid: string, calendar: string) {
  const { userId, workspaceId } = currentAccess(true);
  return db
    .prepare(
      "SELECT deadline,external FROM outlook_links WHERE workspace=? AND actor=? AND mid=? AND calendar=?",
    )
    .all(workspaceId, userId, mid, calendar);
}
export function linkOutlook(
  mid: string,
  calendar: string,
  deadline: string,
  external: string,
) {
  const { userId, workspaceId } = currentAccess(true);
  db.prepare("INSERT OR IGNORE INTO outlook_links VALUES(?,?,?,?,?,?)").run(
    workspaceId,
    userId,
    mid,
    calendar,
    deadline,
    external,
  );
}
