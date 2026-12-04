"use client";

// One proposal of the assistant (web-assistant A-R5, A-R6): what it does, the program with
// the lines it adds and removes against the open file, the compiler's verdict, and the
// explicit actions. Only a program that passed `neuron check` can be inserted.
import { useState } from "react";
import { useTranslations } from "next-intl";
import { Icon } from "@/components/Icon";
import { Badge, Button, ButtonLink } from "@/components/ui";
import { lineDiff, type Proposal } from "@/lib/assistant";
import { useDetails } from "@/lib/details";
import styles from "./assistant.module.css";

export function ProposalCard({
  proposal,
  file,
  current,
  inserted,
  editorHref,
  onInsert,
  onFix,
}: {
  proposal: Proposal;
  /** The file it is about, or `null` without a project. */
  file: string | null;
  /** The file's text now (for the diff); `null` without a project. */
  current: string | null;
  inserted: boolean;
  editorHref: string | null;
  onInsert: (() => void) | null;
  /** Sends the diagnostics back; `null` while the assistant cannot be asked. */
  onFix: (() => void) | null;
}) {
  const t = useTranslations("assistant");
  const details = useDetails();
  const [copied, setCopied] = useState(false);
  const diff = lineDiff(current ?? "", proposal.program);
  const added = diff.filter((d) => d.kind === "add").length;
  const removed = diff.filter((d) => d.kind === "del").length;
  const shown = current === null ? diff.filter((d) => d.kind !== "del") : diff;

  const copy = () => {
    void navigator.clipboard?.writeText(proposal.program).then(() => setCopied(true));
  };

  return (
    <article className={styles.card} aria-label={t("card.label")}>
      {proposal.explanation && <p className={styles.explain}>{proposal.explanation}</p>}
      <div className={styles.cardHead}>
        <Icon name="files" size={15} />
        <span className="mono">{file ?? t("card.newProgram")}</span>
        {current !== null && (
          <span className={`mono ${styles.counts}`} aria-label={t("card.counts", { added, removed })}>
            +{added} −{removed}
          </span>
        )}
        <span style={{ flex: 1 }} />
        {proposal.verified ? (
          <Badge tone="success" icon="shield">
            {t("card.verified", { attempts: proposal.attempts })}
          </Badge>
        ) : (
          <Badge tone="error" icon="warning">
            {t("card.errors", { count: proposal.diagnostics.length })}
          </Badge>
        )}
      </div>
      <pre className={styles.code} aria-label={t("card.program")}>
        {shown.map((d, i) => (
          <span key={i} className={styles.line} data-kind={d.kind}>
            <span className={styles.ln}>{d.kind === "del" ? "" : d.n}</span>
            <span className={styles.sign} aria-label={d.kind === "same" ? undefined : t(`card.${d.kind}`)}>
              {d.kind === "add" ? "+" : d.kind === "del" ? "−" : " "}
            </span>
            {d.text || " "}
            {"\n"}
          </span>
        ))}
      </pre>
      {!proposal.verified && proposal.diagnostics.length > 0 && (
        <ul className={styles.diags}>
          {proposal.diagnostics.map((d, i) => (
            <li key={i}>
              <Icon name="error" size={14} />
              <span className="mono">{d.code}</span>
              {d.line !== null && <span className={styles.muted}>{t("card.line", { line: d.line })}</span>}
              <span>{d.message}</span>
            </li>
          ))}
        </ul>
      )}
      {details && (
        <p className={styles.tech}>
          {[proposal.model && t("card.model", { model: proposal.model }), t("card.attempts", { attempts: proposal.attempts }), proposal.usage && t("card.tokens", { input: proposal.usage.input, output: proposal.usage.output })]
            .filter(Boolean)
            .join(" · ")}
        </p>
      )}
      <div className={styles.actions}>
        {inserted ? (
          <>
            <Badge tone="success" icon="check">
              {t("card.inserted")}
            </Badge>
            {editorHref && (
              <ButtonLink size="sm" href={editorHref} icon="code">
                {t("card.openEditor")}
              </ButtonLink>
            )}
          </>
        ) : proposal.verified && onInsert ? (
          <Button size="sm" variant="primary" icon="check" onClick={onInsert}>
            {t("card.insert", { file: file ?? "" })}
          </Button>
        ) : null}
        {!proposal.verified && (
          <Button size="sm" variant="primary" icon="restart" disabled={!onFix} onClick={() => onFix?.()}>
            {t("card.fix")}
          </Button>
        )}
        <Button size="sm" variant="ghost" icon={copied ? "check" : "copy"} onClick={copy}>
          {copied ? t("card.copied") : t("card.copy")}
        </Button>
        <span className={styles.actionNote}>
          {proposal.verified ? (onInsert || inserted ? t("card.noteInsert") : t("card.noteNoProject")) : t("card.noteErrors")}
        </span>
      </div>
    </article>
  );
}
