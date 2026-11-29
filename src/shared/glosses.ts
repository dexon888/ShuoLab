/**
 * Learner-facing meanings from CC-CEDICT entries (play-test fix C2).
 *
 * The dictionary lists senses in its own order, often starting with a
 * surname, an old variant, an abbreviation or a classifier note, and writes
 * cross-references as 繁|简[pin1 yin1]. Shown as they are, a beginner read
 * 周 as "surname Zhou" and 照片 as "photograph; CL:張|张[zhang1]". The stored
 * definition is unchanged (and still credited to CC-CEDICT); only what is
 * shown is cleaned. Pure.
 */

/** Senses a learner should not meet first: proper names, pronunciation notes and pointers to other entries. */
const DROP = /^(surname |(old |japanese |erhua |archaic )?variant of |used in |short (name )?for |abbr\. for |cl:|see |also pr\.|also written |colloquial pr\.)/i;
/** Register labels: kept, but only after plain senses. */
const MARKED = /^\((literary|dialect|old|archaic|Tw|coll\.|slang|bound form|math\.|sports|onom\.?[^)]*)\)/i;
/** A pointer-only entry: "variant of X", "abbr. for X", "see X". */
const POINTER = /^(?:(?:old |japanese |erhua |archaic )?variant of|abbr\. for|see) (.+)$/i;

/** Turns 繁|简[pin1 yin1] into 简, and drops classifier notes, pronunciation notes and asides. */
function tidy(sense: string): string {
  return sense
    .replace(/\(abbr\. for [^)]*\)/gi, "")
    .replace(/\((?:old |erhua )?variant of [^)]*\)/gi, "")
    .replace(/\(?\s*(?:also|colloquial) pr\.\s*(?:\[[^\]]*\]\s*(?:or\s*)?)+(?:for this sense)?\)?/gi, "")
    .replace(/\s*\(Taiwan pr\.[^)]*\)/gi, "")
    .replace(/\s*\(CL:[^)]*\)/gi, "")
    .replace(/,?\s*CL:.*$/i, "")
    .replace(/[^\s|,;()]+\|([^\s|[,;()]+)\[[^\]]*\]/g, "$1")
    .replace(/([^\s[,;()]+)\[[a-zA-Z:]+\d(?: [a-zA-Z:]+\d)*\]/g, "$1")
    .replace(/[^\s|,;()a-zA-Z]+\|([^\s|,;()a-zA-Z]+)/g, "$1")
    .replace(/^\(bound form\)\s*/i, "")
    .replace(/\(\s*\)/g, "")
    .replace(/\s{2,}/g, " ")
    .replace(/\s+([,;)])/g, "$1")
    .replace(/[\s,;(]+$/, "")
    .trim();
}

/** A sense starting with a capital letter is usually a name (Zhou Dynasty, Hui ethnic group). */
function isName(sense: string): boolean {
  return /^[A-Z][a-z]/.test(sense) && !/^(I|OK)\b/.test(sense);
}

/** The senses worth showing, plain ones first; pointer-only entries become "same as …". */
export function cleanSenses(definition: string | null | undefined): string[] {
  if (!definition) return [];
  const raw = definition
    .split(/;\s*/)
    .map((s) => s.trim())
    .filter(Boolean);
  const plain: string[] = [];
  const marked: string[] = [];
  const names: string[] = [];
  for (const s of raw) {
    if (DROP.test(s)) continue;
    const t = tidy(s);
    if (!t) continue;
    if (isName(t)) names.push(t);
    // Register-marked and long encyclopedic senses come after the plain ones.
    else if (MARKED.test(s) || t.length > 60) marked.push(t);
    else plain.push(t);
  }
  const kept = [...new Set([...plain, ...marked])];
  if (kept.length > 0) return kept;
  if (names.length > 0) return [...new Set(names)];
  for (const s of raw) {
    const m = POINTER.exec(s);
    if (m?.[1]) return [`same as ${tidy(m[1])}`];
  }
  return [];
}

/** A short gloss: the first one or two senses, within about `max` characters. */
export function learnerGloss(definition: string | null | undefined, max = 40): string | null {
  const senses = cleanSenses(definition);
  if (senses.length === 0) return null;
  let out = senses[0] as string;
  const second = senses[1];
  if (second && out.length + second.length + 2 <= max) out = `${out}; ${second}`;
  return [...out].length > max * 2 ? `${[...out].slice(0, max * 2 - 1).join("")}…` : out;
}
