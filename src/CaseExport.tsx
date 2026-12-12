import { useState } from "react";
import { downloadBlob } from "./download";

export async function downloadCaseFile(
  path: string,
  body: unknown,
  filename: string,
) {
  const response = await fetch("/api" + path, {
    method: "POST",
    headers: {
      "x-peritumia-client": "local",
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
  });
  if (!response.ok)
    throw new Error(
      (await response.json().catch(() => ({}))).error || "Export indisponible.",
    );
  downloadBlob(await response.blob(), filename);
}
export function CaseExport({
  path,
  body,
  filename,
  label,
}: {
  path: string;
  body: unknown;
  filename: string;
  label: string;
}) {
  const [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  return (
    <>
      <button
        type="button"
        className="secondary"
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          setError("");
          try {
            await downloadCaseFile(path, body, filename);
          } catch (e) {
            setError((e as Error).message);
          } finally {
            setBusy(false);
          }
        }}
      >
        {busy ? "Préparation…" : label}
      </button>
      {error && <p role="alert">{error}</p>}
    </>
  );
}
