/**
 * Fitting model output to the app's limits before it is validated.
 *
 * Providers enforce the JSON shape while generating, but not every length or
 * item limit, so a reply can be right in substance and still run a few items
 * or characters over: three corrections where the app keeps two, a long note.
 * Rejecting it wasted the call and showed a prepared reply instead (the
 * play-test's main failure). Extra list items and overlong side text are
 * trimmed here; anything that would change the meaning of what is shown (a
 * Chinese line, a question's answer) is left for validation to reject.
 */

/** What to trim: a string's length, a list's length and its items, an object's fields. */
export type Fit = { text: number; plain?: boolean } | { list: number; each?: Fit } | { fields: Readonly<Record<string, Fit>> };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Returns `value` trimmed to `fit`; parts that don't match the expected type are left alone. Pure. */
export function fitOutput(value: unknown, fit: Fit): unknown {
  if ("text" in fit) {
    if (typeof value !== "string") return value;
    const chars = [...value.trim()];
    if (chars.length <= fit.text) return chars.join("");
    // A quote that must stay an exact copy is cut without a mark; shown text gets an ellipsis.
    return fit.plain ? chars.slice(0, fit.text).join("") : `${chars.slice(0, fit.text - 1).join("")}…`;
  }
  if ("list" in fit) {
    if (!Array.isArray(value)) return value;
    const kept = value.slice(0, fit.list);
    return fit.each ? kept.map((v) => fitOutput(v, fit.each as Fit)) : kept;
  }
  if (!isRecord(value)) return value;
  const out: Record<string, unknown> = { ...value };
  for (const [key, inner] of Object.entries(fit.fields)) {
    if (key in out) out[key] = fitOutput(out[key], inner);
  }
  return out;
}

/** Options and questions in the shape the listening, reading and story contracts share. */
export const QUESTION_FIT: Fit = { fields: { question_en: { text: 200 }, options_en: { list: 3, each: { text: 120 } } } };
/** A shown line: its pinyin and English may be trimmed, never its Chinese. */
export const LINE_FIT: Fit = { fields: { pinyin: { text: 400 }, en: { text: 300 } } };
