import { db } from "./store";

db.exec(`CREATE TABLE IF NOT EXISTS signed_contracts (
  matter_id TEXT NOT NULL REFERENCES records(id) ON DELETE CASCADE,
  id TEXT NOT NULL, revision INTEGER NOT NULL, terms TEXT NOT NULL,
  signed_name TEXT NOT NULL, signed_bytes BLOB NOT NULL, signed_pages INTEGER NOT NULL,
  proof_name TEXT NOT NULL DEFAULT '', proof_bytes BLOB, last_request TEXT NOT NULL,
  PRIMARY KEY(matter_id,id))`);

db.exec(`
CREATE TABLE IF NOT EXISTS contract_amendments(
  matter_id TEXT NOT NULL, contract_id TEXT NOT NULL, id TEXT NOT NULL, name TEXT NOT NULL,
  signed_on TEXT NOT NULL, pages INTEGER NOT NULL, bytes BLOB NOT NULL, hash TEXT NOT NULL,
  PRIMARY KEY(matter_id,contract_id,id), UNIQUE(matter_id,contract_id,hash),
  FOREIGN KEY(matter_id,contract_id) REFERENCES signed_contracts(matter_id,id) ON DELETE CASCADE);
CREATE TABLE IF NOT EXISTS contract_page_text(
  matter_id TEXT NOT NULL, contract_id TEXT NOT NULL, document_id TEXT NOT NULL, pages TEXT NOT NULL,
  PRIMARY KEY(matter_id,contract_id,document_id),
  FOREIGN KEY(matter_id,contract_id) REFERENCES signed_contracts(matter_id,id) ON DELETE CASCADE);
CREATE TABLE IF NOT EXISTS contract_obligations(
  matter_id TEXT NOT NULL, contract_id TEXT NOT NULL, id TEXT NOT NULL, revision INTEGER NOT NULL,
  terms TEXT NOT NULL, source TEXT NOT NULL, status TEXT NOT NULL, supersedes TEXT, last_request TEXT NOT NULL,
  PRIMARY KEY(matter_id,contract_id,id), UNIQUE(matter_id,contract_id,source),
  FOREIGN KEY(matter_id,contract_id) REFERENCES signed_contracts(matter_id,id) ON DELETE CASCADE);
CREATE TABLE IF NOT EXISTS contract_interpretations(
  matter_id TEXT NOT NULL, contract_id TEXT NOT NULL, criterion TEXT NOT NULL,
  revision INTEGER NOT NULL, decision TEXT NOT NULL,
  PRIMARY KEY(matter_id,contract_id,criterion,revision),
  FOREIGN KEY(matter_id,contract_id) REFERENCES signed_contracts(matter_id,id) ON DELETE CASCADE);
CREATE TABLE IF NOT EXISTS contract_performances(
  matter_id TEXT NOT NULL, contract_id TEXT NOT NULL, obligation_id TEXT NOT NULL, id TEXT NOT NULL,
  terms TEXT NOT NULL, proof_name TEXT, proof_bytes BLOB, signature TEXT NOT NULL,
  PRIMARY KEY(matter_id,contract_id,id),
  FOREIGN KEY(matter_id,contract_id,obligation_id) REFERENCES contract_obligations(matter_id,contract_id,id) ON DELETE CASCADE);
`);
