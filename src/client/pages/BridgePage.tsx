/**
 * The bridge to real Mandarin (FR-042): paste anything real to see how much
 * of it you know, add its new syllabus words to review with the sentence you
 * met them in, and log listening and reading done outside the app.
 */
import { useState, type FormEvent } from "react";
import { Link } from "react-router";
import { INPUT_KINDS, MAX_PASTE_CHARS, type Analysis, type InputKind, type Token } from "../../shared/bridge";
import { PageHeader } from "../components/PageHeader";
import { Section } from "../components/Section";
import { SyntheticDataNotice } from "../components/SyntheticDataNotice";
import { AsyncStatus } from "../components/AsyncStatus";
import { useAnalyseText, useDeleteInput, useInputLog, useLogInput, useMine, useMined } from "../hooks/queries";
import { ApiRequestError } from "../lib/api";

function bandName(band: string): string {
  return band === "7-9" ? "HSK 7–9" : `HSK ${band}`;
}

function errorText(error: unknown): string {
  return error instanceof ApiRequestError ? error.message : "Something went wrong. Try again.";
}

function Marked({ tokens }: { tokens: readonly Token[] }) {
  return (
    <>
      {tokens.map((tok, i) =>
        tok.kind === "syllabus" ? (
          <span key={i} className="mx-px underline decoration-cobalt decoration-2 underline-offset-4">
            {tok.t}
          </span>
        ) : tok.kind === "outside" ? (
          <span key={i} className="mx-px underline decoration-mist decoration-dotted decoration-2 underline-offset-4">
            {tok.t}
          </span>
        ) : (
          <span key={i}>{tok.t}</span>
        ),
      )}
    </>
  );
}

/** Adds one word to review with a sentence, and says what happened. */
function AddButton({ itemId, hanzi, sentence, source, label }: { itemId: string; hanzi: string; sentence: string; source: string; label: string }) {
  const mine = useMine();
  if (mine.isSuccess) {
    return (
      <p role="status" className="text-sm font-medium">
        {mine.data.cardsCreated > 0 ? `Added: ${mine.data.cardsCreated} review cards, due now.` : "Saved with this sentence; it already had review cards."}
      </p>
    );
  }
  return (
    <>
      <button
        type="button"
        disabled={mine.isPending}
        onClick={() => mine.mutate({ itemId, sentence, source })}
        className="min-h-11 rounded-md border border-cobalt px-3 font-medium text-cobalt hover:bg-wash disabled:opacity-60"
      >
        {label} <span lang="zh-Hans">{hanzi}</span>
      </button>
      {mine.isError ? (
        <p role="alert" className="text-sm text-seal">
          {errorText(mine.error)}
        </p>
      ) : null}
    </>
  );
}

function Results({ a, source }: { a: Analysis; source: string }) {
  const chinese = a.counts.known + a.counts.syllabus + a.counts.outside;
  const hanziOf = new Map(a.newWords.map((w) => [w.itemId, w.hanzi]));
  return (
    <div className="space-y-6">
      {a.synthetic ? <SyntheticDataNotice /> : null}
      <div role="status">
        <p className="text-2xl font-semibold tabular-nums">{a.coverage === null ? "—" : `${Math.round(a.coverage * 100)}% known`}</p>
        <p className="text-mist">
          {chinese === 0
            ? "No Chinese found in this text."
            : `${a.counts.known} of ${chinese} words are ones you have met; ${a.counts.syllabus} are syllabus words you haven't met, and ${a.counts.outside} characters are outside the syllabus. Around 95% known is comfortable reading.`}
        </p>
      </div>

      {a.sentences.length > 0 ? (
        <div>
          <h3 className="font-semibold">The text</h3>
          <p className="mb-2 text-sm text-mist">Solid underline: syllabus words you haven't met. Dotted underline: outside the syllabus.</p>
          <div lang="zh-Hans" className="space-y-1 text-lg leading-relaxed">
            {a.sentences.map((s, i) => (
              <p key={i}>
                <Marked tokens={s} />
              </p>
            ))}
          </div>
        </div>
      ) : null}

      {a.oneAway.length > 0 ? (
        <div>
          <h3 className="font-semibold">One new word away</h3>
          <p className="mb-2 text-sm text-mist">Sentences where you know everything else: the easiest place to pick up a word.</p>
          <ul className="space-y-3">
            {a.oneAway.map((o, i) => (
              <li key={i} className="border-l-4 border-line pl-3">
                <p lang="zh-Hans" className="text-lg">
                  {o.sentence}
                </p>
                <AddButton itemId={o.itemId} hanzi={hanziOf.get(o.itemId) ?? ""} sentence={o.sentence} source={source} label="Add" />
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {a.newWords.length > 0 ? (
        <div>
          <h3 className="font-semibold">New syllabus words</h3>
          <ul className="mt-2 space-y-3">
            {a.newWords.map((w) => (
              <li key={w.itemId} className="border-b border-line pb-3">
                <p>
                  <Link to={`/curriculum/item/${encodeURIComponent(w.itemId)}`} lang="zh-Hans" className="text-xl text-cobalt underline">
                    {w.hanzi}
                  </Link>{" "}
                  <span className="text-mist">{w.pinyin}</span> {w.meaning ? <span>{w.meaning}</span> : null}{" "}
                  <span className="text-sm text-mist">
                    · {bandName(w.band)} · {w.count}× here
                  </span>
                </p>
                <p lang="zh-Hans" className="mt-1 text-mist">
                  {w.sentence}
                </p>
                <AddButton itemId={w.itemId} hanzi={w.hanzi} sentence={w.sentence} source={source} label="Add to review:" />
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {a.outside.length > 0 ? (
        <p className="text-sm text-mist">
          Outside the syllabus, most frequent first: <span lang="zh-Hans">{a.outside.map((o) => o.t).join("、")}</span>. These can't become review cards yet: cards follow the syllabus.
        </p>
      ) : null}
    </div>
  );
}

function CheckText() {
  const analyse = useAnalyseText();
  const [text, setText] = useState("");
  const [source, setSource] = useState("");
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (text.trim()) analyse.mutate(text);
  };
  return (
    <div className="space-y-4">
      <form onSubmit={submit} className="space-y-3">
        <div>
          <label htmlFor="bridge-text" className="mb-1 block font-medium">
            Chinese text
          </label>
          <textarea
            id="bridge-text"
            aria-describedby="bridge-text-hint"
            lang="zh-Hans"
            value={text}
            onChange={(e) => setText(e.target.value)}
            maxLength={MAX_PASTE_CHARS}
            rows={6}
            className="w-full rounded-md border border-mist bg-glaze px-3 py-2 text-lg"
          />
          <p id="bridge-text-hint" className="text-sm text-mist">
            {text.length.toLocaleString("en-US")} of {MAX_PASTE_CHARS.toLocaleString("en-US")} characters. Checked and not kept.
          </p>
        </div>
        <div>
          <label htmlFor="bridge-source" className="mb-1 block font-medium">
            Where it's from (optional)
          </label>
          <input id="bridge-source" aria-describedby="bridge-source-hint" value={source} onChange={(e) => setSource(e.target.value)} maxLength={80} className="min-h-11 w-full rounded-md border border-mist bg-glaze px-3" />
          <p id="bridge-source-hint" className="text-sm text-mist">
            Saved with any sentence you add to review.
          </p>
        </div>
        <button type="submit" disabled={analyse.isPending || !text.trim()} className="min-h-11 rounded-md bg-cobalt px-5 font-semibold text-glaze disabled:opacity-60">
          {analyse.isPending ? "Checking…" : "Check the text"}
        </button>
      </form>
      {analyse.isError ? (
        <p role="alert" className="text-seal">
          {errorText(analyse.error)}
        </p>
      ) : null}
      {analyse.data ? <Results a={analyse.data} source={source.trim()} /> : null}
    </div>
  );
}

function Mined() {
  const mined = useMined();
  if (!mined.data || mined.data.mined.length === 0) return null;
  return (
    <Section title="Added from outside">
      <ul className="space-y-2">
        {mined.data.mined.map((m) => (
          <li key={m.id}>
            <span lang="zh-Hans" className="font-semibold">
              {m.hanzi}
            </span>{" "}
            <span lang="zh-Hans">{m.sentence}</span>
            <span className="text-sm text-mist">
              {" "}
              · {m.source ? `${m.source} · ` : ""}
              {m.createdAt.slice(0, 10)}
            </span>
          </li>
        ))}
      </ul>
    </Section>
  );
}

const KIND_LABEL: Readonly<Record<InputKind, string>> = { listening: "Listening or watching", reading: "Reading" };

function InputLog() {
  const log = useInputLog();
  const add = useLogInput();
  const remove = useDeleteInput();
  const [kind, setKind] = useState<InputKind>("listening");
  const [minutes, setMinutes] = useState("20");
  const [source, setSource] = useState("");
  const submit = (event: FormEvent) => {
    event.preventDefault();
    const n = Number.parseInt(minutes, 10);
    if (!Number.isFinite(n) || n < 1 || !source.trim()) return;
    add.mutate({ kind, minutes: n, source: source.trim() }, { onSuccess: () => setSource("") });
  };
  return (
    <div className="space-y-4">
      <p>Podcasts, shows, videos, articles, books: log the time so Progress can show all your input, not only the app's.</p>
      <form onSubmit={submit} className="grid gap-3 sm:grid-cols-[auto_8rem_1fr_auto] sm:items-end">
        <label className="block">
          <span className="mb-1 block text-sm font-medium">What</span>
          <select value={kind} onChange={(e) => setKind(e.target.value as InputKind)} className="min-h-11 w-full rounded-md border border-mist bg-glaze px-3">
            {INPUT_KINDS.map((k) => (
              <option key={k} value={k}>
                {KIND_LABEL[k]}
              </option>
            ))}
          </select>
        </label>
        <label className="block">
          <span className="mb-1 block text-sm font-medium">Minutes</span>
          <input type="number" min={1} max={600} value={minutes} onChange={(e) => setMinutes(e.target.value)} className="min-h-11 w-full rounded-md border border-mist bg-glaze px-3" />
        </label>
        <label className="block">
          <span className="mb-1 block text-sm font-medium">Source</span>
          <input value={source} onChange={(e) => setSource(e.target.value)} maxLength={80} required className="min-h-11 w-full rounded-md border border-mist bg-glaze px-3" />
        </label>
        <button type="submit" disabled={add.isPending} className="min-h-11 rounded-md bg-cobalt px-5 font-semibold text-glaze disabled:opacity-60">
          Log it
        </button>
      </form>
      {add.isError ? (
        <p role="alert" className="text-seal">
          {errorText(add.error)}
        </p>
      ) : null}
      <AsyncStatus isPending={log.isPending} error={log.error} onRetry={() => void log.refetch()} label="your log">
        {log.data ? (
          <>
            <p role="status">
              <span className="font-semibold tabular-nums">{log.data.minutesThisWeek}</span> minutes in the last 7 days,{" "}
              <span className="font-semibold tabular-nums">{log.data.minutesTotal}</span> in all.
            </p>
            {log.data.entries.length > 0 ? (
              <ul className="mt-2 border-t border-line">
                {log.data.entries.map((e) => (
                  <li key={e.id} className="flex flex-wrap items-center gap-x-3 border-b border-line py-2">
                    <span className="tabular-nums">{e.day}</span>
                    <span>
                      {KIND_LABEL[e.kind]}, {e.minutes} min
                    </span>
                    <span className="min-w-0 flex-1 break-words text-mist">{e.source}</span>
                    <button type="button" disabled={remove.isPending} onClick={() => remove.mutate(e.id)} className="min-h-11 rounded-md px-3 text-sm font-medium text-seal underline disabled:opacity-60">
                      Remove <span className="sr-only">{`${e.source} on ${e.day}`}</span>
                    </button>
                  </li>
                ))}
              </ul>
            ) : null}
          </>
        ) : null}
      </AsyncStatus>
    </div>
  );
}

export function BridgePage() {
  return (
    <>
      <PageHeader zh="真实中文" en="Real Mandarin" summary="Paste anything real, from a post to subtitles to an article, and see how much of it you know." />
      <Section title="Check a text">
        <CheckText />
      </Section>
      <Mined />
      <Section title="Outside listening and reading">
        <InputLog />
      </Section>
    </>
  );
}
