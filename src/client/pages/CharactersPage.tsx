/**
 * The character system (FR-041): syllabus characters by how many words use
 * them, each with its parts, sound series and homophones; and a drill on
 * choosing the right character among ones that sound the same.
 */
import { useState } from "react";
import { Link, useParams } from "react-router";
import { COMPONENTS_NOTE, type CharacterInfo } from "../../shared/characters";
import { AsyncStatus } from "../components/AsyncStatus";
import { PageHeader } from "../components/PageHeader";
import { Section } from "../components/Section";
import { SyntheticDataNotice } from "../components/SyntheticDataNotice";
import { useCharacter, useCharacterDrill, useCharacters, useRecordDrill } from "../hooks/queries";

const PAGE = 100;
const IMPORT_HINT = "Component data isn't imported. Download Make Me a Hanzi's dictionary.txt and run: pnpm components:import --file ./private-data/makemeahanzi/dictionary.txt";

function bandName(band: string): string {
  return band === "7-9" ? "HSK 7–9" : `HSK ${band}`;
}

function CharLink({ char, met }: { char: string; met?: boolean }) {
  return (
    <Link to={`/characters/${encodeURIComponent(char)}`} lang="zh-Hans" className={`font-kai text-2xl underline-offset-4 hover:underline ${met ? "text-ink" : "text-cobalt"}`}>
      {char}
    </Link>
  );
}

function Drill() {
  const drill = useCharacterDrill();
  const record = useRecordDrill();
  const [at, setAt] = useState(0);
  const [chosen, setChosen] = useState<string[]>([]);
  const questions = drill.data?.questions ?? [];
  const q = questions[at];
  const done = questions.length > 0 && chosen.length === questions.length;
  const pick = (c: string) => {
    const next = [...chosen, c];
    setChosen(next);
    if (next.length === questions.length) {
      record.mutate(questions.map((x, i) => ({ word: x.word, answer: x.answer, chosen: next[i] as string })));
    }
  };
  const restart = () => {
    setAt(0);
    setChosen([]);
    record.reset();
    void drill.refetch();
  };

  if (!drill.isFetched && !drill.isFetching) {
    return (
      <div>
        <p className="mb-3">A word you have met with one character missing: choose it from characters that sound the same. It trains telling 在 from 再 when you write.</p>
        <button type="button" onClick={() => void drill.refetch()} className="min-h-11 rounded-md bg-cobalt px-5 font-semibold text-glaze">
          Start
        </button>
      </div>
    );
  }
  return (
    <AsyncStatus isPending={drill.isFetching && !drill.data} error={drill.error} onRetry={() => void drill.refetch()} label="the questions">
      {questions.length === 0 ? (
        <p>No questions yet: they come from words you have met whose characters have sound-alikes in the syllabus.</p>
      ) : done ? (
        <div role="status">
          <p className="text-xl font-semibold">
            {questions.filter((x, i) => chosen[i] === x.answer).length} of {questions.length} right
          </p>
          <ul className="mt-2 space-y-1">
            {questions.map((x, i) =>
              chosen[i] === x.answer ? null : (
                <li key={i}>
                  <span lang="zh-Hans">{x.word}</span>: <CharLink char={x.answer} />, not <span lang="zh-Hans">{chosen[i]}</span>
                </li>
              ),
            )}
          </ul>
          <button type="button" onClick={restart} className="mt-3 min-h-11 rounded-md border border-cobalt px-4 font-medium text-cobalt">
            Ten more
          </button>
        </div>
      ) : q ? (
        <div>
          <p className="text-sm text-mist">
            Question {chosen.length + 1} of {questions.length}
          </p>
          <p lang="zh-Hans" className="mt-1 text-3xl tracking-wide">
            {[...q.word].map((c, i) => (i === q.index ? "＿" : c)).join("")}
          </p>
          <p className="text-mist">{q.pinyin}</p>
          <div role="group" aria-label="Which character?" className="mt-3 flex flex-wrap gap-3">
            {q.options.map((o) => (
              <button
                key={o}
                type="button"
                onClick={() => {
                  pick(o);
                  setAt((n) => n + 1);
                }}
                lang="zh-Hans"
                className="min-h-14 min-w-14 rounded-md border border-line font-kai text-3xl hover:bg-wash"
              >
                {o}
              </button>
            ))}
          </div>
        </div>
      ) : null}
      {record.isError ? <p role="alert" className="mt-2 text-seal">Couldn't save the answers.</p> : null}
    </AsyncStatus>
  );
}

export function CharactersPage() {
  const [shown, setShown] = useState(PAGE);
  const list = useCharacters(shown);
  return (
    <>
      <PageHeader zh="汉字" en="Characters" summary="The characters of the syllabus words, the most used first, with what they are made of and what sounds like them." />
      <Section title="Which character?">
        <Drill />
      </Section>
      <Section title="By use">
        <AsyncStatus isPending={list.isPending} error={list.error} onRetry={() => void list.refetch()} label="the characters">
          {list.data ? (
            <>
              {list.data.synthetic ? (
                <div className="mb-3">
                  <SyntheticDataNotice />
                </div>
              ) : null}
              <p className="mb-3">
                {list.data.total.toLocaleString("en-US")} characters in syllabus words; you have met {list.data.met.toLocaleString("en-US")}. Ordered by how many syllabus words use each, which
                is a measure within the syllabus, not a corpus frequency. Blue: not met yet.
              </p>
              {!list.data.componentsImported ? <p className="mb-3 text-sm text-mist">{IMPORT_HINT}</p> : null}
              <ol className="grid grid-cols-[repeat(auto-fill,minmax(4.5rem,1fr))] gap-2">
                {list.data.items.map((c) => (
                  <li key={c.char} className="rounded-md border border-line px-2 py-1 text-center">
                    <CharLink char={c.char} met={c.met} />
                    <span className="block text-xs text-mist">
                      {c.words} {c.words === 1 ? "word" : "words"}
                      {c.met ? <span className="sr-only">, met</span> : null}
                    </span>
                  </li>
                ))}
              </ol>
              {list.data.items.length < list.data.total ? (
                <button type="button" onClick={() => setShown((n) => n + PAGE)} className="mt-4 min-h-11 rounded-md border border-cobalt px-5 font-semibold text-cobalt">
                  Show more characters
                </button>
              ) : null}
            </>
          ) : null}
        </AsyncStatus>
      </Section>
    </>
  );
}

function Related({ title, list, empty }: { title: string; list: CharacterInfo["series"]; empty: string }) {
  return (
    <Section title={title}>
      {list.length === 0 ? (
        <p className="text-mist">{empty}</p>
      ) : (
        <ul className="flex flex-wrap gap-3">
          {list.map((r) => (
            <li key={r.char} className="rounded-md border border-line px-3 py-1">
              <CharLink char={r.char} met={r.met} /> <span className="text-mist">{r.pinyin.join(", ")}</span>
              {r.band ? <span className="block text-xs text-mist">{bandName(r.band)}{r.met ? ", met" : ""}</span> : null}
            </li>
          ))}
        </ul>
      )}
    </Section>
  );
}

export function CharacterPage() {
  const { char = "" } = useParams();
  const info = useCharacter(char);
  return (
    <>
      <p className="mb-2">
        <Link to="/characters" className="font-medium text-cobalt underline">
          All characters
        </Link>
      </p>
      <AsyncStatus isPending={info.isPending} error={info.error} onRetry={() => void info.refetch()} label="this character">
        {info.data ? <CharacterView c={info.data} /> : null}
      </AsyncStatus>
    </>
  );
}

function CharacterView({ c }: { c: CharacterInfo }) {
  const k = c.components;
  return (
    <>
      <h1 className="mb-6 flex flex-wrap items-baseline gap-x-4">
        <span lang="zh-Hans" className="font-kai text-7xl leading-none">
          {c.char}
        </span>
        <span className="text-2xl text-mist">{c.pinyin.join(", ")}</span>
      </h1>
      <Section title="What it's made of">
        {k ? (
          <>
            <ul className="flex flex-wrap gap-4">
              {k.parts.map((p) => (
                <li key={p.char}>
                  <CharLink char={p.char} /> <span className="text-mist">{p.pinyin.join(", ")}</span>
                  {p.char === k.phonetic ? <span className="ml-1 text-sm font-medium">sound part</span> : p.char === k.semantic ? <span className="ml-1 text-sm font-medium">meaning part</span> : null}
                </li>
              ))}
            </ul>
            <p className="mt-2">
              Radical <span lang="zh-Hans">{k.radical}</span>
              {k.etymologyType === "pictophonetic" ? ". A sound-and-meaning character: one part hints at the sound, the other at the meaning." : null}
              {k.etymologyType === "ideographic" ? ". Its parts together suggest the meaning." : null}
              {k.etymologyType === "pictographic" ? ". It began as a picture." : null}
            </p>
            {k.hint ? <p className="mt-1 text-mist">Hint: {k.hint}</p> : null}
            {k.parts.length === 0 ? <p className="mt-1 text-mist">No breakdown is recorded for this one.</p> : null}
          </>
        ) : (
          <p className="text-mist">{c.componentsImported ? "The component data doesn't cover this character." : IMPORT_HINT}</p>
        )}
        <p className="mt-3 text-sm text-mist">{COMPONENTS_NOTE}</p>
      </Section>
      <Section title="In the syllabus">
        <p>
          {c.wordsUsing > 0 ? `Used in ${c.wordsUsing} syllabus ${c.wordsUsing === 1 ? "word" : "words"}, first at ${bandName(c.band ?? "1")}.` : "Not used in any syllabus word."}{" "}
          {c.itemId ? (
            <Link to={`/curriculum/item/${encodeURIComponent(c.itemId)}`} className="font-medium text-cobalt underline">
              Its syllabus entry
            </Link>
          ) : null}
        </p>
        {c.metWords.length > 0 ? (
          <ul className="mt-2 flex flex-wrap gap-x-4">
            {c.metWords.map((w) => (
              <li key={w.hanzi}>
                <span lang="zh-Hans" className="text-lg">
                  {w.hanzi}
                </span>{" "}
                <span className="text-mist">{w.pinyin}</span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-1 text-mist">You haven't met a word with it yet.</p>
        )}
      </Section>
      <Related title="Same sound part" list={c.series} empty="No syllabus character shares its sound part." />
      <Related title="Sounds the same" list={c.homophones} empty="No syllabus character has the same sound." />
    </>
  );
}
