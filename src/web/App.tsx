import { AppShell } from "@desrius/app-shell";
import { createPlatformClient } from "@desrius/platform-client";
import { useCallback, useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { dailyFocus, passageSchema, type Prayer, type PrayerDetail, type PrayerInput, type PrayerPassage } from "../shared/prayer";

const authUrl = location.hostname === "localhost" || location.hostname === "127.0.0.1" ? "http://localhost:8788" : "https://auth.imantas.de";
const auth = createPlatformClient(authUrl).auth;
type PrayerForm = PrayerInput & { passages: PrayerPassage[] };
const initial = (passage: PrayerPassage | null = null): PrayerForm => ({ title: "", description: "", subject: "", context: "", groups: [], labels: [], passage, passages: passage ? [passage] : [], status: "active" });
const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};
const names = (value: string) => value.split(",").map((v) => v.trim()).filter(Boolean);
const statuses = { active: "Aktiv", answered: "Erhört", paused: "Pausiert", archived: "Archiviert" } as const;
const collectionTypes = { context: "Lebensbereich", group: "Gruppe", label: "Schlagwort" } as const;
type Collection = { id: string; type: keyof typeof collectionTypes; name: string };
const passageText = (p: PrayerPassage) => `${p.bookId} ${p.chapter}${p.startVerse ? `:${p.startVerse}${p.endVerse && p.endVerse !== p.startVerse ? `–${p.endVerse}` : ""}` : ""}`;

async function api<T>(path: string, method = "GET", data?: unknown): Promise<T> {
  const response = await auth.authenticatedFetch(`/api${path}`, {
    method, headers: data === undefined ? undefined : { "Content-Type": "application/json" },
    body: data === undefined ? undefined : JSON.stringify(data), cache: "no-store"
  });
  if (!response.ok) throw new Error("Request failed");
  return response.json() as Promise<T>;
}

function Modal({ label, onDismiss, children }: { label: string; onDismiss: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    dialog?.showModal();
    return () => { if (dialog?.open) dialog.close(); };
  }, []);
  return <dialog ref={ref} className="dialog" aria-labelledby={label} onCancel={(event) => { event.preventDefault(); onDismiss(); }}>{children}</dialog>;
}

function NumberField({
  value,
  onValueChange,
  min,
  max,
  nullable = false,
  ...props
}: {
  value: number | null;
  onValueChange: (value: number | null) => void;
  min: number;
  max: number;
  nullable?: boolean;
  required?: boolean;
}) {
  const format = (next: number | null) => next === null || next === 0 ? "" : String(next);
  const [draft, setDraft] = useState(format(value));
  const focused = useRef(false);

  useEffect(() => {
    if (!focused.current) setDraft(format(value));
  }, [value]);

  return (
    <input
      {...props}
      type="text"
      inputMode="numeric"
      pattern="[0-9]*"
      value={draft}
      onFocus={() => { focused.current = true; }}
      onBlur={() => {
        focused.current = false;
        let next = draft === "" ? (nullable ? null : min) : Number(draft);
        if (next !== null && Number.isFinite(next)) {
          next = Math.min(max, Math.max(min, next));
          onValueChange(next);
          setDraft(format(next));
        } else {
          onValueChange(nullable ? null : min);
          setDraft("");
        }
      }}
      onChange={(event) => {
        const next = event.target.value;
        if (next !== "" && !/^\d*$/.test(next)) return;
        setDraft(next);
        if (next === "") onValueChange(nullable ? null : min);
        else onValueChange(Number(next));
      }}
    />
  );
}

export function App() {
  const [signedIn, setSignedIn] = useState<boolean | null>(null);
  const [accountName, setAccountName] = useState<string>();
  const [error, setError] = useState(false);
  const [busy, setBusy] = useState(false);
  const [prayers, setPrayers] = useState<Prayer[]>([]);
  const [collections, setCollections] = useState<Collection[]>([]);
  const [collectionType, setCollectionType] = useState<Collection["type"]>("context");
  const [collectionName, setCollectionName] = useState("");
  const [collectionEdit, setCollectionEdit] = useState<string | null>(null);
  const [focus, setFocus] = useState<string[]>([]);
  const [filter, setFilter] = useState("active");
  const [search, setSearch] = useState("");
  const [editing, setEditing] = useState<PrayerForm | null>(null);
  const [editId, setEditId] = useState<string | null>(null);
  const [groups, setGroups] = useState("");
  const [labels, setLabels] = useState("");
  const [detail, setDetail] = useState<PrayerDetail | null>(null);
  const [note, setNote] = useState("");
  const [session, setSession] = useState<{ id: string; ids: string[]; index: number; marked: string[]; finished: boolean } | null>(null);
  const reload = useCallback(async () => {
    const [list, collectionList] = await Promise.all([api<Prayer[]>("/requests"), api<Collection[]>("/collections")]);
    setPrayers(list);
    setCollections(collectionList);
    return list;
  }, []);

  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const account = await auth.session();
        if (!active) return;
        setSignedIn(Boolean(account));
        if (!account) return;
        setAccountName(account.user.name);
        const list = await reload();
        const saved = await api<string[] | null>(`/focus/${today()}`);
        if (!active) return;
        const ids = saved ?? dailyFocus(list, today());
        setFocus(ids);
        if (saved === null) await api(`/focus/${today()}`, "PUT", ids);
        const params = new URLSearchParams(location.search);
        if (params.has("book") && params.has("chapter")) {
          const parsed = passageSchema.safeParse({ bookId: params.get("book"), chapter: Number(params.get("chapter")) });
          if (parsed.success) setEditing(initial(parsed.data));
          history.replaceState(null, "", location.pathname);
        }
      } catch {
        if (active) setError(true);
      }
    })();
    return () => { active = false; };
  }, [reload]);

  const run = async (operation: () => Promise<void>) => {
    setError(false); setBusy(true);
    try { await operation(); } catch { setError(true); } finally { setBusy(false); }
  };
  const startEdit = (p?: Prayer) => {
    setEditId(p?.id ?? null);
    setEditing(p ? { title: p.title, description: p.description, subject: p.subject, context: p.context, groups: p.groups, labels: p.labels, passage: p.passage, passages: p.passages, status: p.status } : initial());
    setGroups(p?.groups.join(", ") ?? ""); setLabels(p?.labels.join(", ") ?? "");
  };
  const save = (event: FormEvent) => {
    event.preventDefault();
    if (!editing) return;
    void run(async () => {
      const saved = await api<Prayer>(editId ? `/requests/${editId}` : "/requests", editId ? "PUT" : "POST", { ...editing, passage: editing.passages[0] ?? null, groups: names(groups), labels: names(labels) });
      setEditing(null); setDetail(null);
      const list = await reload();
      const current = focus.filter((id) => list.some((p) => p.id === id && p.status === "active"));
      if (!editId && saved.status === "active" && current.length < 5) {
        const ids = [...current, saved.id];
        await api(`/focus/${today()}`, "PUT", ids); setFocus(ids);
      }
    });
  };
  const openDetail = (id: string) => void run(async () => setDetail(await api<PrayerDetail>(`/requests/${id}`)));
  const mark = (id: string) => run(async () => { await api(`/requests/${id}/prayed`, "POST"); await reload(); });
  const setSelection = (ids: string[]) => run(async () => { await api(`/focus/${today()}`, "PUT", ids); setFocus(ids); });
  const selected = focus.map((id) => prayers.find((p) => p.id === id && p.status === "active")).filter((p): p is Prayer => Boolean(p));
  const shuffle = (replaceId?: string) => {
    const other = replaceId ? selected.filter((p) => p.id !== replaceId).map((p) => p.id) : [];
    const pool = prayers.filter((p) => p.status === "active" && !focus.includes(p.id));
    const fallback = prayers.filter((p) => p.status === "active" && !other.includes(p.id) && !pool.some((item) => item.id === p.id));
    const randomize = (items: Prayer[]) => items.map((p) => ({ p, key: crypto.getRandomValues(new Uint32Array(1))[0] })).sort((a, b) => a.key - b.key).map(({ p }) => p.id);
    const choices = [...randomize(pool), ...randomize(fallback)];
    void setSelection(replaceId ? [...other, ...choices.slice(0, 1)] : choices.slice(0, 5));
  };
  const filtered = prayers.filter((p) => (filter === "all" || p.status === filter) &&
    [p.title, p.description, p.subject, p.context, ...p.groups, ...p.labels].join(" ").toLocaleLowerCase().includes(search.toLocaleLowerCase()));
  const bibleUrl = (p: PrayerPassage) => `https://bible.imantas.de/?book=${encodeURIComponent(p.bookId)}&chapter=${p.chapter}${p.startVerse ? `&verse=${p.startVerse}` : ""}`;

  return <AppShell
      appId="prayer"
      appName="Gebet"
      accountName={accountName}
      accountAction={signedIn
        ? <button className="imantas-sign-out" type="button" disabled={busy} onClick={() => void run(async () => {
            await auth.signOut(); setSignedIn(false); setAccountName(undefined); setPrayers([]); setCollections([]); setFocus([]); setEditing(null); setDetail(null); setSession(null);
          })}>Abmelden</button>
        : signedIn === false && <a href={auth.loginUrl(location.href)}>Anmelden</a>}
    >
    <main className="prayer">
      {signedIn === null ? <p role={error ? "alert" : "status"}>{error ? "Die Anmeldung ist gerade nicht erreichbar." : "Wird geladen …"}</p> : !signedIn ?
        <><h1>Gebet</h1><p>Melde dich an, um deine privaten Gebete zu sehen.</p><a href={auth.loginUrl(location.href)}>Anmelden</a></> :
        <>
          <div className="intro"><div><p className="eyebrow">IMANTAS</p><h1>Gebet</h1><p>Ein ruhiger Ort für das, was dir wichtig ist.</p></div><button onClick={() => startEdit()}>Gebet hinzufügen</button></div>
          <p className="muted">Deine Gebete sind privat. Gruppen dienen nur der Organisation und werden nicht geteilt.</p>
          {error && <p role="alert">Etwas ist schiefgegangen. Bitte versuche es erneut.</p>}
          <section><h2>Heute</h2><p>Eine kleine Auswahl für heute.</p>
            {selected.length === 0 && <p>Noch keine Gebete in der heutigen Auswahl.</p>}
            <div className="grid">{selected.map((p) => <article className="card" key={p.id}><h3>{p.title}</h3>{p.description && <p>{p.description}</p>}{p.context && <small>{p.context}</small>}
              <p className="muted">{p.lastPrayedAt ? `Zuletzt gebetet: ${new Date(p.lastPrayedAt).toLocaleDateString("de")}` : "Noch nicht gebetet"}</p>
              <div className="actions"><button disabled={busy} onClick={() => void mark(p.id)}>Dafür gebetet</button><button onClick={() => openDetail(p.id)}>Details</button><button disabled={busy} onClick={() => shuffle(p.id)}>Ersetzen</button></div>
            </article>)}</div>
            <div className="actions"><button disabled={!selected.length || busy} onClick={() => void run(async () => {
              const ids = selected.map((p) => p.id);
              const created = await api<{ id: string }>("/sessions", "POST", { ids, source: "daily", localDate: today() });
              setSession({ id: created.id, ids, index: 0, marked: [], finished: false });
            })}>Gebetszeit beginnen</button><button disabled={!selected.length || busy} onClick={() => shuffle()}>Neu mischen</button></div>
          </section>
          <section><h2>Alle Gebete</h2><div className="filters"><label>Gebete durchsuchen<input value={search} onChange={(e) => setSearch(e.target.value)} /></label>
            <label>Status<select value={filter} onChange={(e) => setFilter(e.target.value)}><option value="all">Alle</option>{Object.entries(statuses).map(([id, label]) => <option key={id} value={id}>{label}</option>)}</select></label></div>
            <div className="grid">{filtered.map((p) => <article className="card" key={p.id}><h3>{p.title}</h3><p>{[p.context, p.subject, ...p.groups, ...p.labels].filter(Boolean).join(" · ")}</p><div className="actions"><button onClick={() => openDetail(p.id)}>Details</button>{p.status === "active" && <button disabled={busy || (!focus.includes(p.id) && selected.length >= 5)} onClick={() => void setSelection(focus.includes(p.id) ? selected.filter((item) => item.id !== p.id).map((item) => item.id) : [...selected.map((item) => item.id), p.id])}>{focus.includes(p.id) ? "Aus Heute entfernen" : "Zu Heute hinzufügen"}</button>}</div></article>)}</div>
          </section>
          <section><h2>Sammlungen</h2><p>Lebensbereiche, Gruppen und Schlagwörter bleiben privat.</p>
            <form className="collection-form" onSubmit={(event) => {
              event.preventDefault(); void run(async () => {
                if (collectionEdit) await api(`/collections/${collectionEdit}`, "PUT", { name: collectionName });
                else await api("/collections", "POST", { type: collectionType, name: collectionName });
                setCollectionName(""); setCollectionEdit(null); await reload();
              });
            }}>
              <label>Art<select disabled={Boolean(collectionEdit)} value={collectionType} onChange={(e) => setCollectionType(e.target.value as Collection["type"])}>{Object.entries(collectionTypes).map(([id, label]) => <option key={id} value={id}>{label}</option>)}</select></label>
              <label>Name<input required maxLength={100} value={collectionName} onChange={(e) => setCollectionName(e.target.value)} /></label>
              <button disabled={busy}> {collectionEdit ? "Umbenennen" : "Hinzufügen"}</button>
              {collectionEdit && <button type="button" onClick={() => { setCollectionEdit(null); setCollectionName(""); }}>Abbrechen</button>}
            </form>
            <ul className="collection-list">{collections.map((item) => <li key={item.id}><span>{collectionTypes[item.type]}: <button onClick={() => { setFilter("all"); setSearch(item.name); }}>{item.name}</button></span><span className="actions"><button onClick={() => { setCollectionEdit(item.id); setCollectionType(item.type); setCollectionName(item.name); }}>Umbenennen</button><button disabled={busy} onClick={() => { if (confirm("Sammlung entfernen? Die Gebete bleiben erhalten.")) void run(async () => { await api(`/collections/${item.id}`, "DELETE"); await reload(); }); }}>Entfernen</button></span></li>)}</ul>
          </section>
          <button onClick={() => void run(async () => {
            const data = await api<unknown>("/export");
            const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }));
            const link = document.createElement("a"); link.href = url; link.download = "imantas-prayer.json"; link.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
          })}>Meine Daten exportieren</button>
        </>}
    </main>
    {editing && <Modal label="form-title" onDismiss={() => setEditing(null)}><h2 id="form-title">{editId ? "Gebet bearbeiten" : "Gebet hinzufügen"}</h2><form onSubmit={save} className="form">
      <label>Wofür möchtest du beten?<input required maxLength={200} value={editing.title} onChange={(e) => setEditing({ ...editing, title: e.target.value })} /></label>
      <label>Details<textarea maxLength={5000} value={editing.description} onChange={(e) => setEditing({ ...editing, description: e.target.value })} /></label>
      <details><summary>Weitere Angaben</summary><div className="form">
        <label>Person oder Thema<input maxLength={200} value={editing.subject} onChange={(e) => setEditing({ ...editing, subject: e.target.value })} /></label>
        <label>Lebensbereich<input list="contexts" maxLength={100} value={editing.context} onChange={(e) => setEditing({ ...editing, context: e.target.value })} /></label><datalist id="contexts">{collections.filter((c) => c.type === "context").map((c) => <option key={c.id} value={c.name} />)}</datalist>
        <label>Gruppen (durch Kommas getrennt)<input value={groups} onChange={(e) => setGroups(e.target.value)} /></label>
        <label>Schlagwörter (durch Kommas getrennt)<input value={labels} onChange={(e) => setLabels(e.target.value)} /></label>
        <label>Status<select value={editing.status} onChange={(e) => setEditing({ ...editing, status: e.target.value as PrayerInput["status"] })}>{Object.entries(statuses).map(([id, label]) => <option key={id} value={id}>{label}</option>)}</select></label>
        <fieldset><legend>Bibelstellen</legend>
          {editing.passages.map((passage, index) => <fieldset key={index}><legend>Bibelstelle {index + 1}</legend>
            <label>Buchkürzel<input required pattern="[A-Z0-9]{3}" maxLength={3} value={passage.bookId} onChange={(e) => setEditing({ ...editing, passages: editing.passages.map((p, i) => i === index ? { ...p, bookId: e.target.value.toUpperCase() } : p) })} /></label>
            <label>Kapitel<NumberField min={1} max={200} required value={passage.chapter} onValueChange={(next) => setEditing({ ...editing, passages: editing.passages.map((p, i) => i === index ? { ...p, chapter: next ?? 1 } : p) })} /></label>
            <label>Vers (optional)<NumberField min={1} max={200} nullable value={passage.startVerse ?? null} onValueChange={(next) => setEditing({ ...editing, passages: editing.passages.map((p, i) => i === index ? { ...p, startVerse: next ?? undefined, endVerse: undefined } : p) })} /></label>
            <button type="button" onClick={() => setEditing({ ...editing, passages: editing.passages.filter((_, i) => i !== index) })}>Bibelstelle entfernen</button>
          </fieldset>)}
          <button type="button" disabled={editing.passages.length >= 20} onClick={() => setEditing({ ...editing, passages: [...editing.passages, { bookId: "", chapter: 1 }] })}>Bibelstelle hinzufügen</button>
        </fieldset>
      </div></details>
      {editing.passages.length > 0 && <p>Bibelstellen: {editing.passages.map(passageText).join("; ")}</p>}
      {error && <p role="alert">Speichern fehlgeschlagen. Bitte prüfe deine Eingaben und versuche es erneut.</p>}
      <div className="actions"><button disabled={busy}>Speichern</button><button type="button" onClick={() => setEditing(null)}>Abbrechen</button></div>
    </form></Modal>}
    {detail && !editing && <Modal label="detail-title" onDismiss={() => setDetail(null)}>
      <h2 id="detail-title">{detail.prayer.title}</h2><p className="text">{detail.prayer.description}</p><p>{[detail.prayer.subject, detail.prayer.context, ...detail.prayer.groups, ...detail.prayer.labels].filter(Boolean).join(" · ")}</p>
      {detail.prayer.passages.map((passage, index) => <p key={index}><a href={bibleUrl(passage)}>In der Bibel öffnen: {passageText(passage)}</a></p>)}
      <div className="actions"><button onClick={() => startEdit(detail.prayer)}>Bearbeiten</button><button disabled={busy} onClick={() => void run(async () => { await api(`/requests/${detail.prayer.id}/prayed`, "POST"); await reload(); setDetail(await api<PrayerDetail>(`/requests/${detail.prayer.id}`)); })}>Dafür gebetet</button></div>
      <h3>Verlauf</h3><p>{new Date(detail.prayer.createdAt).toLocaleString("de")} · {statuses[detail.prayer.status]}</p>
      {detail.prayer.answeredAt && <p>Erhört: {new Date(detail.prayer.answeredAt).toLocaleString("de")}</p>}
      {detail.events.map((event) => <p key={event.id}>{event.eventType === "prayed" ? "Gebetet" : `Status: ${event.status ? statuses[event.status] : "–"}`}: {new Date(event.occurredAt).toLocaleString("de")}</p>)}
      {detail.updates.map((item) => <p key={item.id} className="text">{new Date(item.createdAt).toLocaleDateString("de")} · {item.body}</p>)}
      <form onSubmit={(e) => { e.preventDefault(); void run(async () => { await api(`/requests/${detail.prayer.id}/updates`, "POST", { body: note }); setNote(""); setDetail(await api<PrayerDetail>(`/requests/${detail.prayer.id}`)); }); }}>
        <label>Was möchtest du festhalten?<textarea required maxLength={5000} value={note} onChange={(e) => setNote(e.target.value)} /></label><button disabled={busy}>Notiz hinzufügen</button>
      </form>
      {error && <p role="alert">Die Aktion ist fehlgeschlagen. Bitte versuche es erneut.</p>}
      <div className="actions"><button onClick={() => setDetail(null)}>Schließen</button><button disabled={busy} onClick={() => { if (confirm("Dieses Gebet und sein Verlauf werden endgültig gelöscht. Fortfahren?")) void run(async () => { await api(`/requests/${detail.prayer.id}`, "DELETE"); setDetail(null); await reload(); }); }}>Endgültig löschen</button></div>
    </Modal>}
    {session && <Modal label="session-title" onDismiss={() => {
      if (busy) return;
      if (session.finished) setSession(null);
      else void run(async () => { await api(`/sessions/${session.id}`, "POST"); setSession({ ...session, finished: true }); });
    }}>
      {session.finished ? <><h2 id="session-title">Gebetszeit beendet</h2><p>{session.marked.length ? "Du hast für diese Anliegen gebetet:" : "Keine Anliegen als gebetet markiert."}</p><ul>{session.marked.map((id) => <li key={id}>{prayers.find((p) => p.id === id)?.title}</li>)}</ul><button onClick={() => setSession(null)}>Schließen</button></>
        : <><h2 id="session-title">{prayers.find((p) => p.id === session.ids[session.index])?.title}</h2><p className="text">{prayers.find((p) => p.id === session.ids[session.index])?.description}</p>
          {prayers.find((p) => p.id === session.ids[session.index])?.passages.map((passage, index) => <p key={index}><a href={bibleUrl(passage)}>Bibelstelle öffnen: {passageText(passage)}</a></p>)}
          <div className="actions"><button disabled={busy || session.marked.includes(session.ids[session.index])} onClick={() => void run(async () => {
              await api(`/sessions/${session.id}/items/${session.ids[session.index]}`, "PUT", { result: "prayed" });
              setSession({ ...session, marked: [...session.marked, session.ids[session.index]] }); await reload();
            })}>Dafür gebetet</button>
            <button disabled={busy || session.index === 0} onClick={() => setSession({ ...session, index: session.index - 1 })}>Zurück</button>
            <button disabled={busy} onClick={() => void run(async () => {
              if (!session.marked.includes(session.ids[session.index])) await api(`/sessions/${session.id}/items/${session.ids[session.index]}`, "PUT", { result: "skipped" });
              if (session.index + 1 >= session.ids.length) {
                await api(`/sessions/${session.id}`, "POST"); setSession({ ...session, finished: true });
              } else setSession({ ...session, index: session.index + 1 });
            })}>{session.index + 1 >= session.ids.length ? "Abschließen" : "Weiter / überspringen"}</button>
            <button disabled={busy} onClick={() => void run(async () => { await api(`/sessions/${session.id}`, "POST"); setSession({ ...session, finished: true }); })}>Beenden</button></div>{error && <p role="alert">Die Aktion ist fehlgeschlagen.</p>}</>}
    </Modal>}
  </AppShell>;
}
