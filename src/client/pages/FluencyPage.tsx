/**
 * Speaking fluency (FR-040): timed narration on a new prompt, and retelling a
 * story three times in shrinking time (the 4/3/2 shape, scaled to 2/1.5/1
 * minutes). Measures come from the word timings: speech rate, mean length of
 * run and pauses. They describe fluency, not correctness.
 */
import { useEffect, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router";
import {
  LONG_PAUSE_MS,
  NARRATION_PROMPTS,
  NARRATION_SECONDS,
  PAUSE_MS,
  RETELL_ROUNDS,
  type FluencyAttempt,
  type FluencyMeasures,
  type NarrationPrompt,
} from "../../shared/fluency";
import { defaultSettings } from "../../shared/settings";
import { AsyncStatus } from "../components/AsyncStatus";
import { PageHeader } from "../components/PageHeader";
import { Section } from "../components/Section";
import { useFluency, useMe, useRecordFluency, useStories, useStory } from "../hooks/queries";
import { problemText } from "../speech/problems";
import { useVoice } from "../speech/useVoice";

export const MEASURE_NOTE = `Speech rate counts characters (one syllable each) per minute from your first word to your last. A pause is a silence of ${PAUSE_MS / 1000} s or more; a run is what you say between pauses. These describe fluency, not correctness, and are not an HSK result.`;

function seconds(n: number): string {
  const m = Math.floor(n / 60);
  const s = Math.round(n % 60);
  return m > 0 ? `${m}:${String(s).padStart(2, "0")}` : `${s} s`;
}

export function Measures({ m, label }: { m: FluencyMeasures; label?: string }) {
  if (m.characters === 0) return <p className="text-mist">No Chinese was heard, so there is nothing to measure.</p>;
  return (
    <dl aria-label={label} className="grid grid-cols-2 gap-x-4 gap-y-2 sm:grid-cols-4">
      <div>
        <dt className="text-sm text-mist">Speech rate</dt>
        <dd className="text-xl font-semibold tabular-nums">{m.charsPerMinute}</dd>
        <dd className="text-sm text-mist">characters a minute</dd>
      </div>
      <div>
        <dt className="text-sm text-mist">Mean length of run</dt>
        <dd className="text-xl font-semibold tabular-nums">{m.meanLengthOfRun}</dd>
        <dd className="text-sm text-mist">characters between pauses</dd>
      </div>
      <div>
        <dt className="text-sm text-mist">Pauses</dt>
        <dd className="text-xl font-semibold tabular-nums">{m.pausesPerMinute}</dd>
        <dd className="text-sm text-mist">
          a minute; {m.longPauses} over {LONG_PAUSE_MS / 1000} s
        </dd>
      </div>
      <div>
        <dt className="text-sm text-mist">Speaking time</dt>
        <dd className="text-xl font-semibold tabular-nums">{seconds(m.speakingSeconds)}</dd>
        <dd className="text-sm text-mist">{m.characters} characters</dd>
      </div>
    </dl>
  );
}

/** Start, a countdown, and Stop, for one stretch of continuous speech. */
function Recorder({
  limit,
  label,
  disabled,
  onDone,
}: {
  limit: number;
  label: string;
  disabled?: boolean;
  onDone: (outcome: { transcript: string; words: { text: string; offsetMs: number; durationMs: number }[]; audioSeconds: number }) => void;
}) {
  const me = useMe();
  const { speechRate } = me.data?.settings ?? defaultSettings();
  const voice = useVoice(null, speechRate);
  const [startedAt, setStartedAt] = useState<number | null>(null);
  const [now, setNow] = useState(0);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);
  useEffect(
    () => () => {
      if (timer.current) clearInterval(timer.current);
      voice.stop();
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );
  const listening = startedAt !== null;
  const start = async () => {
    const at = Date.now();
    setStartedAt(at);
    setNow(at);
    timer.current = setInterval(() => setNow(Date.now()), 500);
    const outcome = await voice.narrate(limit);
    if (timer.current) clearInterval(timer.current);
    timer.current = null;
    setStartedAt(null);
    if (outcome) onDone({ transcript: outcome.transcript, words: outcome.words, audioSeconds: outcome.audioSeconds });
  };
  const left = startedAt === null ? limit : Math.max(0, limit - Math.floor((now - startedAt) / 1000));
  return (
    <div>
      <div className="flex flex-wrap items-center gap-3">
        {listening ? (
          <button type="button" onClick={() => voice.stop()} className="min-h-11 rounded-md bg-seal px-5 font-semibold text-glaze">
            Stop
          </button>
        ) : (
          <button type="button" disabled={disabled || voice.state.phase !== "idle"} onClick={() => void start()} className="min-h-11 rounded-md bg-cobalt px-5 font-semibold text-glaze disabled:opacity-60">
            {label}
          </button>
        )}
        <span role="timer" aria-live="off" className="text-lg tabular-nums">
          {listening ? `${seconds(left)} left` : `${seconds(limit)}`}
        </span>
        {listening && voice.state.phase === "listening" ? <span className="text-mist">Listening. Keep talking; pauses are fine.</span> : null}
      </div>
      {voice.state.problem ? (
        <p role="alert" className="mt-2 text-seal">
          {problemText(voice.state.problem)}
        </p>
      ) : null}
    </div>
  );
}

function SpeechGate({ children }: { children: React.ReactNode }) {
  const me = useMe();
  const voice = useVoice(null, 1);
  const speech = me.data?.providers.find((p) => p.id === "speech") ?? null;
  if (me.isPending) return <p className="text-mist">Loading…</p>;
  if (speech === null || speech.mode === "missing") return <p className="text-mist">Speaking practice needs the speech service, which is not set up.</p>;
  if (!voice.canRecord) return <p className="text-mist">Speaking practice needs a microphone on a secure (https) page.</p>;
  return <>{children}</>;
}

function Narration({ unseen }: { unseen: readonly string[] }) {
  const record = useRecordFluency();
  const [length, setLength] = useState<number>(NARRATION_SECONDS[0]);
  const [skip, setSkip] = useState(0);
  const [result, setResult] = useState<FluencyAttempt | null>(null);
  const fresh = NARRATION_PROMPTS.filter((p) => unseen.includes(p.id));
  const pool: readonly NarrationPrompt[] = fresh.length > 0 ? fresh : NARRATION_PROMPTS;
  const prompt = pool[skip % pool.length] as NarrationPrompt;
  const isNew = unseen.includes(prompt.id);
  return (
    <div className="space-y-4">
      <div className="border-l-4 border-cobalt pl-3">
        <p lang="zh-Hans" className="text-2xl">
          {prompt.zh}
        </p>
        <p className="text-mist">{prompt.en}</p>
        <p className="mt-1 text-sm text-mist">
          {isNew ? "A new prompt: this one counts toward your fluency trend." : "You have answered every prompt once; repeats are practice and are left out of the trend."} Written for ShuoLab, not HSK content.
        </p>
      </div>
      <fieldset>
        <legend className="mb-1 text-sm font-medium">How long</legend>
        <div className="flex flex-wrap gap-2">
          {NARRATION_SECONDS.map((s) => (
            <label key={s} className={`flex min-h-11 items-center gap-2 rounded-md border px-3 ${length === s ? "border-cobalt" : "border-line"}`}>
              <input type="radio" name="narration-length" checked={length === s} onChange={() => setLength(s)} />
              {s} seconds
            </label>
          ))}
        </div>
      </fieldset>
      <div className="flex flex-wrap gap-3">
        <Recorder
          key={`${prompt.id}-${length}`}
          limit={length}
          label="Start talking"
          onDone={(o) =>
            record.mutate(
              { kind: "narration", taskId: crypto.randomUUID(), round: null, source: prompt.id, limitSeconds: length, transcript: o.transcript.slice(0, 2000), words: o.words.slice(0, 800), audioSeconds: Math.min(130, o.audioSeconds) },
              { onSuccess: (d) => setResult(d.attempt) },
            )
          }
        />
        <button type="button" onClick={() => { setSkip((n) => n + 1); setResult(null); }} className="min-h-11 rounded-md border border-ink px-4 font-medium">
          Another prompt
        </button>
      </div>
      {result ? (
        <div role="status" className="space-y-2">
          <Measures m={result.measures} label="This narration" />
          <p lang="zh-Hans" className="text-mist">
            {result.transcript}
          </p>
        </div>
      ) : null}
      {record.isError ? <p role="alert" className="text-seal">Couldn't save this attempt. Try again.</p> : null}
    </div>
  );
}

function Retelling({ storyId }: { storyId: string }) {
  const story = useStory(storyId);
  const record = useRecordFluency();
  const [taskId] = useState(() => crypto.randomUUID());
  const [rounds, setRounds] = useState<FluencyAttempt[]>([]);
  return (
    <AsyncStatus isPending={story.isPending} error={story.error} onRetry={() => void story.refetch()} label="the story">
      {story.data ? (
        <div className="space-y-4">
          <details className="border-l-4 border-line pl-3">
            <summary className="min-h-11 cursor-pointer py-2 font-medium">
              <span lang="zh-Hans">{story.data.story.titleZh}</span>: read it again before you start
            </summary>
            <ul className="mt-2 space-y-1">
              {story.data.story.lines.map((l, i) => (
                <li key={i} lang="zh-Hans" className="text-lg">
                  {l.zh}
                </li>
              ))}
            </ul>
          </details>
          <p>Tell it in your own words three times, each time shorter. The point is to get faster and smoother, not to add detail.</p>
          <ol className="space-y-4">
            {RETELL_ROUNDS.map((limit, i) => {
              const done = rounds[i];
              return (
                <li key={limit} className="border-t border-line pt-3">
                  <p className="mb-2 font-semibold">
                    Round {i + 1}: {seconds(limit)}
                  </p>
                  {done ? (
                    <Measures m={done.measures} label={`Round ${i + 1}`} />
                  ) : (
                    <Recorder
                      limit={limit}
                      label={`Start round ${i + 1}`}
                      disabled={rounds.length !== i || record.isPending}
                      onDone={(o) =>
                        record.mutate(
                          { kind: "retell", taskId, round: i + 1, source: `story:${storyId}`, limitSeconds: limit, transcript: o.transcript.slice(0, 2000), words: o.words.slice(0, 800), audioSeconds: Math.min(130, o.audioSeconds) },
                          { onSuccess: (d) => setRounds((r) => [...r, d.attempt]) },
                        )
                      }
                    />
                  )}
                </li>
              );
            })}
          </ol>
          {rounds.length === RETELL_ROUNDS.length ? (
            <p role="status" className="font-medium">
              Speech rate {rounds.map((r) => r.measures.charsPerMinute).join(" → ")} characters a minute across the three rounds.
            </p>
          ) : null}
          {record.isError ? <p role="alert" className="text-seal">Couldn't save this round. Try again.</p> : null}
        </div>
      ) : null}
    </AsyncStatus>
  );
}

function StoryChoice() {
  const stories = useStories();
  const [, setParams] = useSearchParams();
  const finished = stories.data?.stories.filter((s) => s.finishedAt !== null).slice(0, 5) ?? [];
  return (
    <AsyncStatus isPending={stories.isPending} error={stories.error} onRetry={() => void stories.refetch()} label="your stories">
      {finished.length === 0 ? (
        <p>
          Retelling works on something you have read or heard.{" "}
          <Link to="/stories" className="font-medium text-cobalt underline">
            Finish a story
          </Link>{" "}
          first, then come back.
        </p>
      ) : (
        <ul className="space-y-2">
          {finished.map((s) => (
            <li key={s.id}>
              <button type="button" onClick={() => setParams({ story: s.id })} className="min-h-11 rounded-md border border-line px-4 text-left hover:bg-wash">
                Retell <span lang="zh-Hans">{s.titleZh}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </AsyncStatus>
  );
}

export function FluencyPage() {
  const summary = useFluency();
  const [params] = useSearchParams();
  const storyId = params.get("story");
  return (
    <>
      <PageHeader zh="说" en="Speaking fluency" summary="Talk for a minute or two without stopping, and see how fast and smoothly it comes out." />
      <SpeechGate>
        <Section title="Timed narration">
          <AsyncStatus isPending={summary.isPending} error={summary.error} onRetry={() => void summary.refetch()} label="your prompts">
            {summary.data ? <Narration unseen={summary.data.unseenPrompts} /> : null}
          </AsyncStatus>
        </Section>
        <Section title="Retell a story">{storyId ? <Retelling key={storyId} storyId={storyId} /> : <StoryChoice />}</Section>
      </SpeechGate>
      <Section title="How it is measured">
        <p className="text-sm text-mist">{MEASURE_NOTE} Only first answers to new prompts count toward the trend on Progress.</p>
      </Section>
    </>
  );
}
