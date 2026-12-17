"use client";

// The assistant page (spec web-assistant): ask for Neuron code in plain words; the Core API
// asks the model and checks the answer with `neuron check`; you accept a checked program
// into the project file. Classic mode (no AI) is the default. Nothing is invented here:
// without the Core API's propose endpoint the page says the assistant is not connected.
import { useSearchParams } from "next/navigation";
import { useEffect, useMemo, useRef, useState, useSyncExternalStore, type KeyboardEvent } from "react";
import { useTranslations } from "next-intl";
import { AppHeader } from "@/components/shell/AppHeader";
import { Icon, type IconName } from "@/components/Icon";
import { Alert, Badge, Button, ButtonLink, LogoMark, Segmented, TextField, PasswordField } from "@/components/ui";
import {
  MODE_KEY,
  OWN_KEY,
  addExchange,
  assistantStatus,
  historyKeyOf,
  loadHistory,
  newExchange,
  parseHistory,
  parseMode,
  parseOwn,
  propose,
  saveHistory,
  targetsOf,
  useStored,
  writeStored,
  type Dialect,
  type Exchange,
  type Mode,
  type OwnModel,
} from "@/lib/assistant";
import { useCommands, type Command } from "@/lib/commands";
import { getProject, saveProject, writeFile, type Project } from "@/lib/projects";
import { ProposalCard } from "./ProposalCard";
import styles from "./assistant.module.css";

const DIALECTS: Dialect[] = ["mcu", "plc", "hdl", "robot", "host", "cell"];
const SUGGESTIONS: { id: "explain" | "wire" | "fault"; icon: IconName }[] = [
  { id: "explain", icon: "code" },
  { id: "wire", icon: "pin" },
  { id: "fault", icon: "warning" },
];

export function AssistantFromQuery() {
  const id = useSearchParams().get("project");
  return <AssistantPage key={id ?? "scratch"} projectId={id} />;
}

const noop = () => () => undefined;
const dayPart = () => {
  const h = new Date().getHours();
  return h < 12 ? "morning" : h < 19 ? "afternoon" : "evening";
};

export function AssistantPage({ projectId }: { projectId: string | null }) {
  const t = useTranslations("assistant");
  const tx = useTranslations("explorer");
  const tp = useTranslations("shell.palette");
  const [project, setProject] = useState<Project | null>(null);
  const [missing, setMissing] = useState(false);
  const [status, setStatus] = useState<"checking" | "ready" | "missing" | "unknown">("checking");
  // Mode, your model and the history are read after hydration (the server renders the
  // defaults); the key of your own model lives only in this component.
  const mode = parseMode(useStored(MODE_KEY));
  const ownSaved = parseOwn(useStored(OWN_KEY));
  const [key, setKey] = useState("");
  const own: OwnModel = { ...ownSaved, key };
  const storedHistory = useStored(historyKeyOf(projectId));
  const saved = useMemo(() => parseHistory(storedHistory), [storedHistory]);
  // Requests still waiting for their reply (saved when they finish).
  const [live, setLive] = useState<Exchange[]>([]);
  const history = useMemo(() => [...saved.filter((e) => !live.some((l) => l.id === e.id)), ...live], [saved, live]);
  // The exchanges shown as the open conversation (ids); empty shows the start screen.
  const [thread, setThread] = useState<string[]>([]);
  const [goal, setGoal] = useState("");
  const [file, setFile] = useState<string | null>(null);
  const [dialect, setDialect] = useState<Dialect>("mcu");
  const [busy, setBusy] = useState(false);
  const [inserted, setInserted] = useState<Set<string>>(new Set());
  const input = useRef<HTMLTextAreaElement>(null);
  const part = useSyncExternalStore(noop, dayPart, () => "day");

  useEffect(() => {
    void assistantStatus().then(setStatus);
    if (projectId) void getProject(projectId).then((p) => (p ? setProject(p) : setMissing(true)));
  }, [projectId]);

  const targets = useMemo(() => (project ? targetsOf(project) : []), [project]);
  const target = targets.find((x) => x.file === file) ?? targets[0] ?? null;

  const setMode = (m: Mode) => writeStored(MODE_KEY, m);
  const setOwn = (o: OwnModel) => {
    setKey(o.key);
    writeStored(OWN_KEY, JSON.stringify({ baseUrl: o.baseUrl, model: o.model }));
  };

  const shown = thread.map((id) => history.find((e) => e.id === id)).filter((e): e is Exchange => !!e);
  const recent = [...history].reverse().slice(0, 6);
  const connected = status === "ready";
  const canSend = mode !== "classic" && connected && !busy && goal.trim().length > 0 && (mode !== "byo" || own.key.trim().length > 0);

  const send = async (text: string, source?: string) => {
    const g = text.trim();
    if (!g || mode === "classic") return;
    const ex = newExchange(g, target?.file ?? null);
    setLive((l) => [...l, ex]);
    setThread((th) => [...th, ex.id]);
    setGoal("");
    setBusy(true);
    const last = shown.at(-1)?.reply;
    const r = await propose({
      goal: g,
      dialect: target?.dialect ?? dialect,
      board: target?.board,
      source: source ?? (last && !inserted.has(shown.at(-1)?.id ?? "") ? last.program : target ? project?.files[target.file] : undefined),
      mode,
      own: mode === "byo" ? own : undefined,
    });
    const done: Exchange = { ...ex, reply: r.ok ? r.proposal : null, error: r.ok ? null : r.error };
    if (!r.ok && r.error === "not_connected") setStatus("missing");
    saveHistory(projectId, addExchange(loadHistory(projectId), done));
    setLive((l) => l.filter((x) => x.id !== ex.id));
    setBusy(false);
  };

  const insert = (ex: Exchange) => {
    if (!project || !ex.reply || !ex.file) return;
    const next = writeFile(project, ex.file, ex.reply.program);
    setProject(next);
    void saveProject(next);
    setInserted((s) => new Set(s).add(ex.id));
  };

  const fix = (ex: Exchange) => {
    if (!ex.reply) return;
    const list = ex.reply.diagnostics.map((d) => `${d.code}${d.line !== null ? ` (line ${d.line})` : ""}: ${d.message}`).join("\n");
    void send(t("fixGoal", { errors: list }), ex.reply.program);
  };

  const onKey = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && (e.ctrlKey || e.metaKey) && canSend) {
      e.preventDefault();
      void send(goal);
    }
  };

  const commands = useMemo<Command[]>(
    () => [{ id: "assistant.new", group: tp("groups.navigate"), title: t("newConversation"), icon: "plus", run: () => setThread([]) }],
    [t, tp],
  );
  useCommands("assistant", commands);

  const editorHref = project ? `/ide?project=${encodeURIComponent(project.id)}` : null;
  const crumbs = project
    ? [{ label: tx("projects"), href: "/projects" }, { label: project.name, href: editorHref ?? undefined }, { label: t("title") }]
    : undefined; // the nav already says "Assistant"

  const prompt = (
    <div className={styles.prompt} data-disabled={mode === "classic" || !connected || undefined}>
      <label className={styles.srOnly} htmlFor="assistant-goal">
        {t("goalLabel")}
      </label>
      <textarea
        id="assistant-goal"
        ref={input}
        className={styles.goal}
        rows={2}
        value={goal}
        placeholder={mode === "classic" ? t("placeholderClassic") : t("placeholder")}
        disabled={mode === "classic"}
        onChange={(e) => setGoal(e.target.value)}
        onKeyDown={onKey}
      />
      <div className={styles.promptBar}>
        {targets.length > 0 ? (
          <label className={styles.chip}>
            <Icon name="files" size={14} />
            <span className={styles.srOnly}>{t("fileLabel")}</span>
            <select value={target?.file ?? ""} onChange={(e) => setFile(e.target.value)}>
              {targets.map((x) => (
                <option key={x.file} value={x.file}>
                  {x.file}
                </option>
              ))}
            </select>
          </label>
        ) : (
          <label className={styles.chip}>
            <Icon name="code" size={14} />
            <span className={styles.srOnly}>{t("dialectLabel")}</span>
            <select value={dialect} onChange={(e) => setDialect(e.target.value as Dialect)}>
              {DIALECTS.map((d) => (
                <option key={d} value={d}>
                  {t(`dialect.${d}`)}
                </option>
              ))}
            </select>
          </label>
        )}
        <span className={styles.chipStatic}>
          <Icon name="shield" size={14} />
          {t("checkedBy")}
        </span>
        <span style={{ flex: 1 }} />
        <Button variant="primary" size="sm" icon="send" busy={busy} disabled={!canSend} onClick={() => void send(goal)}>
          {t("send")}
        </Button>
      </div>
    </div>
  );

  return (
    <div className={styles.frame}>
      <AppHeader current="assistant" projectId={project?.id ?? projectId} crumbs={crumbs} />
      <div className={styles.modeBar}>
        <Segmented
          label={t("modeLabel")}
          value={mode}
          onChange={setMode}
          options={[
            { value: "classic", label: t("mode.classic") },
            { value: "assistant", label: t("mode.assistant") },
            { value: "byo", label: t("mode.byo") },
          ]}
        />
        <span className={styles.modeNote}>{t(`modeNote.${mode}`)}</span>
        <span style={{ flex: 1 }} />
        {mode !== "classic" &&
          (status === "checking" ? (
            <Badge icon="clock">{t("status.checking")}</Badge>
          ) : connected ? (
            <Badge tone="success" icon="shield">
              {t("status.ready")}
            </Badge>
          ) : (
            <Badge tone="warning" icon="warning">
              {t("status.missing")}
            </Badge>
          ))}
        {shown.length > 0 && (
          <Button size="sm" variant="ghost" icon="plus" onClick={() => setThread([])}>
            {t("newConversation")}
          </Button>
        )}
      </div>

      <main className={styles.main}>
        {missing && (
          <Alert tone="error" title={tx("noProject")}>
            <ButtonLink size="sm" href="/assistant" icon="chevronLeft">
              {t("withoutProject")}
            </ButtonLink>
          </Alert>
        )}
        {mode === "byo" && (
          <form className={styles.own} aria-label={t("own.title")} onSubmit={(e) => e.preventDefault()}>
            <TextField label={t("own.baseUrl")} size="md" placeholder="https://…/v1" value={own.baseUrl} onChange={(e) => setOwn({ ...own, baseUrl: e.target.value })} />
            <TextField label={t("own.model")} size="md" value={own.model} onChange={(e) => setOwn({ ...own, model: e.target.value })} />
            <PasswordField
              label={t("own.key")}
              size="md"
              autoComplete="off"
              showLabel={t("own.show")}
              hideLabel={t("own.hide")}
              value={own.key}
              onChange={(e) => setKey(e.target.value)}
              hint={t("own.keyHint")}
            />
          </form>
        )}
        {mode !== "classic" && status !== "checking" && !connected && (
          <Alert tone="info" title={t("notConnected.title")}>
            {t("notConnected.body")}
          </Alert>
        )}

        {shown.length === 0 ? (
          <div className={styles.start}>
            <span className={styles.mark}>
              <LogoMark size={44} />
            </span>
            <p className={styles.greeting}>{t(`greeting.${part}`)}</p>
            <h1 className={styles.title}>{t("headline")}</h1>
            <p className={styles.lead}>{t("lead")}</p>
            {prompt}
            <ul className={styles.suggestions}>
              {SUGGESTIONS.map((s) => (
                <li key={s.id}>
                  <button
                    type="button"
                    className={styles.suggestion}
                    disabled={mode === "classic"}
                    onClick={() => {
                      setGoal(t(`suggest.${s.id}.goal`));
                      input.current?.focus();
                    }}
                  >
                    <span className={styles.suggestIcon}>
                      <Icon name={s.icon} size={16} />
                    </span>
                    <strong>{t(`suggest.${s.id}.title`)}</strong>
                    <span className={styles.muted}>{t(`suggest.${s.id}.body`)}</span>
                  </button>
                </li>
              ))}
            </ul>
            <section className={styles.recent} aria-labelledby="recent-title">
              <h2 id="recent-title">
                <Icon name="clock" size={15} />
                {t("recent")}
              </h2>
              {recent.length === 0 ? (
                <p className={styles.muted}>{t("noRecent")}</p>
              ) : (
                <ul>
                  {recent.map((e) => (
                    <li key={e.id}>
                      <button type="button" onClick={() => setThread([e.id])}>
                        <span className={styles.recentGoal}>{e.goal}</span>
                        <span className={styles.recentWhen}>{new Date(e.at).toLocaleString(undefined, { dateStyle: "short", timeStyle: "short" })}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>
        ) : (
          <div className={styles.thread}>
            <ol className={styles.messages} aria-live="polite" aria-label={t("conversation")}>
              {shown.map((e) => (
                <li key={e.id}>
                  <div className={styles.user}>
                    <p>{e.goal}</p>
                    <span className={styles.muted}>{new Date(e.at).toLocaleTimeString(undefined, { timeStyle: "short" })}</span>
                  </div>
                  <div className={styles.reply}>
                    <span className={styles.replyMark} aria-hidden="true">
                      <LogoMark size={22} />
                    </span>
                    <div className={styles.replyBody}>
                      <strong className={styles.replyWho}>{t("who")}</strong>
                      {e.reply ? (
                        <ProposalCard
                          proposal={e.reply}
                          file={e.file}
                          current={project && e.file ? (project.files[e.file] ?? "") : null}
                          inserted={inserted.has(e.id)}
                          editorHref={editorHref}
                          onInsert={project && e.file ? () => insert(e) : null}
                          onFix={mode !== "classic" && connected && !busy ? () => fix(e) : null}
                        />
                      ) : e.error ? (
                        <Alert tone={e.error === "quota" || e.error === "not_connected" ? "warning" : "error"} title={t(`error.${e.error}.title`)}>
                          {t(`error.${e.error}.body`)}
                        </Alert>
                      ) : (
                        <p className={styles.pending}>
                          <span className={styles.dots} aria-hidden="true" />
                          {t("pending")}
                        </p>
                      )}
                    </div>
                  </div>
                </li>
              ))}
            </ol>
            {prompt}
          </div>
        )}
        <p className={styles.safety}>
          <Icon name="shield" size={14} />
          {t("safety")}
        </p>
      </main>
    </div>
  );
}
