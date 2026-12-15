import { useEffect, useState } from "react";
import type { ReviewState } from "../shared/legal-review";
import { api } from "./api";

export function useLegalReview(matterId: string) {
  const path = "/matters/" + matterId + "/legal-review";
  const [state, setState] = useState<ReviewState>();
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    setState(undefined);
    setBusy(true);
    api<ReviewState>(path, undefined, "GET", signal)
      .then((data) => {
        if (!signal.aborted) setState(data);
      })
      .catch((e) => {
        if (!signal.aborted) setError(e.message);
      })
      .finally(() => {
        if (!signal.aborted) setBusy(false);
      });
    return () => controller.abort();
  }, [path]);
  function reset() {
    setError("");
    setNotice("");
  }
  async function run(work: () => Promise<void>, message = "") {
    if (busy) return;
    reset();
    setBusy(true);
    try {
      await work();
      setNotice(message);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function reload() {
    setState(await api<ReviewState>(path));
  }
  return { path, state, setState, busy, error, notice, reset, run, reload };
}
export type LegalContext = ReturnType<typeof useLegalReview>;
