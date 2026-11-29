/**
 * Imports character components from Make Me a Hanzi (FR-041), from the
 * dictionary.txt file the owner downloaded:
 *
 *   pnpm components:import --file ./private-data/makemeahanzi/dictionary.txt
 *
 * Nothing is fetched from the network. The data is LGPL-3.0 and labelled as
 * such wherever it is shown, never as HSK content. Re-running replaces it.
 */
import { existsSync, readFileSync, statSync } from "node:fs";
import { basename, resolve } from "node:path";
import { parseArgs } from "node:util";
import { parseComponents } from "../src/shared/characters";
import { applyStatements, renderSqlScript, type QueryFn } from "../src/server/services/curriculum-import";
import { componentStatements } from "../src/server/services/characters";
import { executeRemoteScript, hasCurriculumTables, openLocalDatabase, remoteQuery } from "./lib/d1";
import { sha256Hex } from "./lib/report";

const USAGE = `Usage:
  pnpm components:import --file <dictionary.txt> [--dry-run] [--remote] [--persist-to <dir>]
`;

function fail(message: string): never {
  console.error(`${message}\n\n${USAGE}`);
  process.exit(2);
}

async function run(query: QueryFn, write: (s: ReturnType<typeof componentStatements>) => Promise<void>, text: string, name: string, sha: string, dryRun: boolean) {
  const [edition] = await query("SELECT id FROM curriculum_editions WHERE is_active = 1 LIMIT 1");
  if (!edition) {
    console.error("No active edition. Import the HSK vocabulary first (pnpm curriculum:import).");
    return 1;
  }
  const { records, skipped } = parseComponents(text);
  if (records.length === 0) {
    console.error("No characters could be read. Is this Make Me a Hanzi's dictionary.txt?");
    return 1;
  }
  const words = (await query(`SELECT hanzi FROM curriculum_items WHERE edition_id = '${String(edition.id).replaceAll("'", "''")}' AND item_type = 'vocab'`)) as unknown as { hanzi: string }[];
  const used = new Set(words.flatMap((w) => [...w.hanzi].filter((c) => /\p{Script=Han}/u.test(c))));
  const have = new Set(records.map((r) => r.character));
  const missing = [...used].filter((c) => !have.has(c));
  console.log(`${records.length} characters read (${skipped} lines skipped); ${records.filter((r) => r.phonetic).length} with a sound part.`);
  console.log(`${used.size} characters used in syllabus words: ${used.size - missing.length} covered, ${missing.length} not in the file${missing.length ? ` (${missing.slice(0, 20).join("")}${missing.length > 20 ? "…" : ""})` : ""}.`);
  if (dryRun) {
    console.log("\nDry run: nothing was written.");
    return 0;
  }
  await write(componentStatements(String(edition.id), records, { name, sha256: sha }, new Date().toISOString()));
  console.log("\nComponents stored, labelled Make Me a Hanzi (LGPL-3.0), not HSK.");
  return 0;
}

async function main(): Promise<number> {
  const { values } = parseArgs({
    options: { file: { type: "string" }, "dry-run": { type: "boolean", default: false }, remote: { type: "boolean", default: false }, "persist-to": { type: "string" } },
  });
  if (!values.file) fail("Missing --file.");
  const path = resolve(values.file);
  if (!existsSync(path) || !statSync(path).isFile()) fail(`File not found: ${path}`);
  const bytes = readFileSync(path);
  const text = new TextDecoder("utf-8").decode(bytes);
  const name = basename(path);
  const sha = sha256Hex(bytes);
  const dryRun = values["dry-run"] ?? false;
  if (values.remote) return run(remoteQuery, async (s) => executeRemoteScript(renderSqlScript(s)), text, name, sha, dryRun);
  const local = await openLocalDatabase(values["persist-to"]);
  try {
    if (!(await hasCurriculumTables(local.query))) {
      console.error("The local database has no tables yet. Run `pnpm db:migrate:local` first.");
      return 1;
    }
    return await run(local.query, (s) => applyStatements(local.db, s), text, name, sha, dryRun);
  } finally {
    await local.dispose();
  }
}

main().then(
  (code) => process.exit(code),
  (error: unknown) => {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
  },
);
