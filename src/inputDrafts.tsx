import {
  createContext,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useReducer,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { api } from "./api";
import { WarningCircle } from "@phosphor-icons/react";
import type { Identity } from "./types";
import "./input-drafts.css";

type Snapshot = { revision: number; values: object | null };
type Scope = { userId: string; workspaceId: string; matterId: string };
type Phase = "loading" | "empty" | "pending" | "saved" | "failed" | "conflict";
export type DraftRow = {
  draftId?: string;
  key: string;
  matterId: string;
  revision: number;
  updatedAt: number | null;
  issue?: "conflict" | "failed";
};
export const draftIndexChanged = "peritumia-drafts-changed";

// Keep a single ordered stream of writes per form, including across a quick
// close/reopen. The server checks both the account and the base revision.
class InputDraft {
  phase: Phase = "loading";
  values: object | null = null;
  listeners = new Set<() => void>();
  revision?: number;
  editedAt?: number;
  private pending = false;
  private largeWrite = false;
  private timer?: number;
  private writing?: Promise<boolean>;
  private reading?: Promise<void>;

  constructor(
    readonly scope: Scope,
    readonly key: string,
    private read: () => Promise<Snapshot>,
    private release: () => void,
  ) {}

  private notify(phase: Phase) {
    this.phase = phase;
    for (const listener of this.listeners) listener();
    if (phase !== "loading" && phase !== "pending")
      window.dispatchEvent(new Event(draftIndexChanged));
  }

  load(replace = false) {
    if (this.reading) return this.reading;
    // Keep the old answers out of submissions while fetching a new revision.
    if (replace) this.notify("loading");
    const before = this.values;
    this.reading = this.read()
      .then(({ revision, values }) => {
        this.revision = revision;
        if (replace && this.values === before) this.pending = false;
        if (this.pending) {
          if (values) this.notify("conflict");
          else this.notify("pending");
        } else {
          this.values = values;
          this.notify(values ? "saved" : "empty");
        }
      })
      .catch(() => this.notify(replace ? "conflict" : "failed"))
      .finally(() => {
        this.reading = undefined;
      });
    return this.reading;
  }

  subscribe(listener: () => void) {
    this.listeners.add(listener);
    if (this.phase === "loading") void this.load();
    else listener();
    return () => {
      this.listeners.delete(listener);
      if (!this.listeners.size) {
        void this.flush().then((ok) => {
          if (ok && !this.listeners.size && !this.pending) this.release();
        });
      }
    };
  }

  change(values: object | null) {
    if (values === null && this.values === null && !this.pending) return;
    this.values = values;
    this.editedAt = Date.now();
    this.pending = true;
    if (this.phase === "conflict") return;
    this.notify("pending");
    window.clearTimeout(this.timer);
    this.timer = window.setTimeout(() => void this.flush(), 350);
  }

  consumed(revision: number | undefined) {
    // The business request already cleared this exact revision atomically.
    // A user can reopen the same form before the last subscriber is released.
    if (
      revision === undefined ||
      this.revision !== revision ||
      this.pending ||
      this.writing
    )
      return;
    this.revision = revision + 1;
    this.values = null;
    this.notify("empty");
  }

  get atRiskOnClose() {
    // A small, single keepalive write can finish after pagehide. A queued
    // follow-up, a failed write or a large request needs this page to stay open.
    return (
      this.largeWrite ||
      (this.pending &&
        (!!this.writing ||
          this.revision === undefined ||
          this.phase === "failed" ||
          this.phase === "conflict" ||
          new Blob([JSON.stringify(this.values)]).size >= 57_000))
    );
  }

  async flush(): Promise<boolean> {
    window.clearTimeout(this.timer);
    if (this.reading) await this.reading;
    if (this.writing) return this.writing;
    if (!this.pending || this.phase === "conflict") return !this.pending;
    if (this.revision === undefined) {
      await this.load();
      if (this.revision === undefined) return false;
      return this.flush();
    }
    if (!this.writing)
      this.writing = this.save().finally(() => {
        this.writing = undefined;
      });
    return this.writing;
  }

  private async save() {
    while (this.pending) {
      this.pending = false;
      const body = JSON.stringify({
        ...this.scope,
        key: this.key,
        revision: this.revision,
        values: this.values,
      });
      try {
        this.largeWrite = new Blob([body]).size >= 60_000;
        const response = await fetch("/api/input-drafts", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-peritumia-client": "local",
          },
          body,
          keepalive: !this.largeWrite,
        });
        if (response.status === 401)
          window.dispatchEvent(new Event("peritumia-auth-expired"));
        if (!response.ok) {
          this.pending = true;
          this.notify(response.status === 409 ? "conflict" : "failed");
          return false;
        }
        this.revision = (await response.json()).revision;
      } catch {
        this.pending = true;
        this.notify("failed");
        return false;
      } finally {
        this.largeWrite = false;
      }
    }
    this.notify(this.values ? "saved" : "empty");
    return true;
  }

  retry() {
    if (this.pending) void this.flush();
    else void this.load();
  }
  // An already mounted form (notably the home composer) can still hold an
  // older revision. Only adopt a newer server snapshot on explicit resume.
  adopt(row: ResumeRequest, prepare: () => void) {
    if (
      row.issue ||
      this.pending ||
      this.writing ||
      this.reading ||
      (this.revision ?? 0) >= row.revision ||
      !row.values
    )
      return;
    prepare();
    this.revision = row.revision;
    this.values = row.values;
    this.notify("saved");
  }
}

function createStore({ user, workspace }: Identity) {
  const entries = new Map<string, InputDraft>();
  const reads = new Map<
    string,
    Promise<{ drafts: (Snapshot & { key: string })[] }>
  >();
  function get(key: string, matterId: string) {
    const id = JSON.stringify([matterId, key]);
    const existing = entries.get(id);
    if (existing) return existing;
    const scope = { userId: user.id, workspaceId: workspace.id, matterId };
    async function read() {
      let request = reads.get(matterId);
      if (!request) {
        request = api<{ drafts: (Snapshot & { key: string })[] }>(
          "/input-drafts?" + new URLSearchParams(scope),
        ).finally(() => reads.delete(matterId));
        reads.set(matterId, request);
      }
      const { drafts } = await request;
      return (
        drafts.find((row) => row.key === key) ?? { revision: 0, values: null }
      );
    }
    const entry = new InputDraft(scope, key, read, () => {
      if (entries.get(id) === entry) entries.delete(id);
    });
    entries.set(id, entry);
    return entry;
  }
  async function flush() {
    const saved = await Promise.all(
      [...entries.values()].map((entry) => entry.flush()),
    );
    return saved.every(Boolean);
  }
  function beforeUnload(event: BeforeUnloadEvent) {
    if ([...entries.values()].some((entry) => entry.atRiskOnClose)) {
      event.preventDefault();
      event.returnValue = true;
    }
    void flush();
  }
  const identity = { userId: user.id, workspaceId: workspace.id };
  // The originating form may have unmounted while another screen submitted
  // its contents. Never resolve a newer revision by looking the form up again.
  async function clearSubmitted(entry: InputDraft, values: object) {
    const id = JSON.stringify([entry.scope.matterId, entry.key]);
    if (!(await entry.flush())) return false;
    if (
      entry.values !== values ||
      entry.phase !== "saved" ||
      (entries.has(id) && entries.get(id) !== entry)
    )
      return false;
    // Keep an immediate reopen ordered behind this write. A changed revision
    // in another tab is rejected by the server, leaving that draft intact.
    entries.set(id, entry);
    entry.change(null);
    const saved = await entry.flush();
    if (!entry.listeners.size && entries.get(id) === entry) entries.delete(id);
    return saved;
  }
  async function index(signal: AbortSignal) {
    const { drafts: rows, accessible } = await api<{
      drafts: DraftRow[];
      accessible: string[];
    }>(
      "/input-drafts/index?" + new URLSearchParams(identity),
      undefined,
      undefined,
      signal,
    );
    const byId = new Map(
      rows.map((row) => [JSON.stringify([row.matterId, row.key]), row]),
    );
    for (const [id, entry] of entries) {
      if (entry.phase !== "conflict" && entry.phase !== "failed") continue;
      if (!entry.editedAt) continue;
      const { matterId } = entry.scope;
      if (matterId && !accessible.includes(matterId)) continue;
      byId.set(id, {
        ...byId.get(id),
        key: entry.key,
        matterId,
        revision: entry.revision ?? 0,
        updatedAt: entry.editedAt,
        issue: entry.phase,
      });
    }
    return [...byId.values()].sort(
      (a, b) =>
        Number(!!b.issue) - Number(!!a.issue) ||
        (b.updatedAt ?? 0) - (a.updatedAt ?? 0),
    );
  }
  async function inspect(row: DraftRow) {
    const { matterId, key } = row;
    const data = await api<Snapshot>(
      "/input-drafts?" + new URLSearchParams({ ...identity, matterId, key }),
    );
    const local = entries.get(JSON.stringify([matterId, key]));
    if (
      local?.phase === "conflict" ||
      (local?.phase === "failed" && local.editedAt)
    )
      return local.values;
    if (
      !data.values ||
      data.revision !== row.revision ||
      local?.phase === "pending"
    )
      throw new Error(
        "Cette saisie a changé. Actualisez la liste avant de la reprendre.",
      );
    return data.values;
  }
  return { get, flush, beforeUnload, index, inspect, identity, clearSubmitted };
}

const DraftContext = createContext<ReturnType<typeof createStore> | null>(null);
export const useDraftStore = () => useContext(DraftContext);
export type ResumeRequest = DraftRow & { values: object | null };
const ResumeContext = createContext<{
  request?: ResumeRequest;
  select: (request?: ResumeRequest) => void;
}>({ select: () => {} });
export const useDraftNavigation = () => useContext(ResumeContext);

// Let each section open its own dialog once its data is ready. Never simulate a
// click, replay a submit handler or grant an approval while following a link.
export function useResumeInput(
  matterId: string,
  open: (
    key: string,
    values: object | null,
    request: ResumeRequest,
  ) => boolean | void,
) {
  const { request, select } = useDraftNavigation();
  const handled = useRef<ResumeRequest | undefined>(undefined);
  useEffect(() => {
    if (
      !request ||
      request === handled.current ||
      request.matterId !== matterId
    )
      return;
    if (open(request.key, request.values, request)) {
      handled.current = request;
      select();
    }
  });
}

export function useFlushInputDrafts() {
  const store = useContext(DraftContext);
  return async () => {
    if (
      store &&
      !(await store.flush()) &&
      !window.confirm(
        "Certaines saisies n’ont pas pu être enregistrées. Quitter cet espace quand même ?",
      )
    )
      throw new Error("Les saisies sont encore disponibles dans cet espace.");
  };
}

export function InputDraftProvider({
  identity,
  children,
}: {
  identity: Identity;
  children: ReactNode;
}) {
  const [store] = useState(() => createStore(identity));
  const [request, select] = useState<ResumeRequest>();
  const navigation = useMemo(() => ({ request, select }), [request]);
  useLayoutEffect(() => {
    const onHide = () => {
      if (document.visibilityState === "hidden") store.flush();
    };
    window.addEventListener("beforeunload", store.beforeUnload);
    window.addEventListener("pagehide", store.flush);
    window.addEventListener("blur", store.flush);
    window.addEventListener("online", store.flush);
    document.addEventListener("visibilitychange", onHide);
    return () => {
      window.removeEventListener("beforeunload", store.beforeUnload);
      window.removeEventListener("pagehide", store.flush);
      window.removeEventListener("blur", store.flush);
      window.removeEventListener("online", store.flush);
      document.removeEventListener("visibilitychange", onHide);
      store.flush();
    };
  }, [store]);
  return (
    <DraftContext.Provider value={store}>
      <ResumeContext.Provider value={navigation}>
        {children}
      </ResumeContext.Provider>
    </DraftContext.Provider>
  );
}

// Callers select editable data explicitly. Never replay a submit, a consent,
// a file input, or an imperative change handler to restore a form.
export function useInputDraft<T extends object>(
  key: string | null,
  matterId: string,
  values: T,
  restore: (saved: T) => void,
  { preferInitial = false, requireLoaded = false } = {},
) {
  const store = useContext(DraftContext);
  const entry = useMemo(
    () => (key && store ? store.get(key, matterId) : null),
    [store, key, matterId],
  );
  const [, update] = useReducer((n) => n + 1, 0);
  const snapshot = JSON.stringify(values);
  const form = useMemo(
    () => ({
      initial: values,
      previous: snapshot,
      preferInitial,
      separate: false,
      hydrated: false,
      resumed: false,
      reloading: false,
      restore,
    }),
    [entry],
  );
  useResumeInput(matterId, (requested, _, row) => {
    if (!entry || key !== requested || entry.phase === "loading") return;
    if (form.separate && entry.revision === row.revision && row.values) {
      form.separate = false;
      form.resumed = true;
      form.previous = JSON.stringify(row.values);
      form.restore(row.values as T);
      return true;
    }
    entry.adopt(row, () => {
      form.preferInitial = false;
      form.hydrated = false;
    });
    return true;
  });

  useLayoutEffect(() => {
    form.restore = restore;
    if (!entry || snapshot === form.previous) return;
    form.previous = snapshot;
    form.hydrated = true;
    form.separate = false;
    form.resumed = false;
    entry.change(snapshot === JSON.stringify(form.initial) ? null : values);
  });
  useLayoutEffect(() => {
    if (!entry) return;
    return entry.subscribe(() => {
      if (
        !form.hydrated &&
        entry.phase !== "loading" &&
        (entry.values || entry.phase === "empty")
      ) {
        form.hydrated = true;
        const saved = (entry.values as T | null) ?? form.initial;
        // A newly prepared request is already scoped to an explicit selection.
        // Preserve the other draft until the user edits or explicitly resumes it.
        form.separate =
          form.preferInitial &&
          !form.reloading &&
          !!entry.values &&
          JSON.stringify(saved) !== form.previous;
        if (!form.separate) {
          form.previous = JSON.stringify(saved);
          form.resumed = !!entry.values;
          if (entry.values || form.reloading) form.restore(saved);
        }
        form.reloading = false;
      }
      update();
    });
  }, [entry, form]);

  async function clear() {
    if (!entry || form.separate || form.previous !== snapshot) return;
    form.hydrated = true;
    form.resumed = false;
    if (entry.values || entry.phase === "pending") {
      entry.change(null);
      await entry.flush();
    }
  }
  function discard() {
    if (
      !window.confirm(
        "Effacer ce brouillon et rétablir les valeurs de départ ?",
      )
    )
      return;
    void clear();
    form.previous = JSON.stringify(form.initial);
    form.restore(form.initial);
  }
  const flush = () => entry?.flush() ?? Promise.resolve(true);
  const submittedValues = entry?.values;
  let status: ReactNode = null;
  if (entry && entry.phase !== "loading" && entry.phase !== "empty") {
    const warning = entry.phase === "conflict" || entry.phase === "failed";
    status = (
      <span className="input-draft" role={warning ? "alert" : "status"}>
        {warning && <WarningCircle size={18} aria-hidden="true" />}
        {entry.phase === "conflict" ? (
          <>
            Brouillon modifié dans un autre onglet. Votre saisie reste affichée.
            <button
              type="button"
              className="text-button"
              onClick={() => {
                if (
                  !window.confirm(
                    "Remplacer votre saisie par la version enregistrée ?",
                  )
                )
                  return;
                form.hydrated = false;
                form.reloading = true;
                void entry.load(true);
              }}
            >
              Recharger la version enregistrée
            </button>
          </>
        ) : entry.phase === "failed" ? (
          <>
            {entry.revision === undefined
              ? "Impossible de charger le brouillon."
              : "Enregistrement automatique indisponible."}
            <button
              type="button"
              className="text-button"
              onClick={() => entry.retry()}
            >
              Réessayer
            </button>
          </>
        ) : form.separate ? (
          "Un autre brouillon est conservé. Modifier cette demande le remplacera."
        ) : (
          <>
            {entry.phase === "pending"
              ? "Enregistrement…"
              : form.resumed
                ? "Brouillon repris"
                : "Brouillon enregistré"}
            {entry.values && (
              <button type="button" className="text-button" onClick={discard}>
                Effacer le brouillon
              </button>
            )}
          </>
        )}
      </span>
    );
  }
  const identity = entry && {
    userId: entry.scope.userId,
    workspaceId: entry.scope.workspaceId,
  };
  return {
    ready:
      !entry ||
      (entry.phase !== "loading" &&
        (!requireLoaded || entry.revision !== undefined)),
    status,
    clear,
    clearSubmitted:
      store && entry && submittedValues
        ? () => store.clearSubmitted(entry, submittedValues)
        : undefined,
    consumed: (revision: number | undefined) => entry?.consumed(revision),
    flush,
    revision: () => entry?.revision,
    identity: identity ?? undefined,
  };
}
