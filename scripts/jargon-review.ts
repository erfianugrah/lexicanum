#!/usr/bin/env bun
/**
 * jargon-review - flag jargon that a doc uses before explaining it, with a model.
 * Abbreviations are not its job: tests/abbreviations.test.ts decides those.
 *
 *   bun scripts/jargon-review.ts FILE...          review every paragraph
 *   bun scripts/jargon-review.ts --changed [REV]  only first uses in paragraphs
 *                                                 touched since REV
 *   bun scripts/jargon-review.ts --apply FILE...  also insert " (gloss)" where
 *                                                 that is safe; read the diff
 *
 * Exit 0: no flags, or --apply inserted them all. Exit 1: flags remain. Exit 2:
 * the model could not be asked or answered garbage (nothing is written), or the
 * arguments are unusable.
 *
 * A flag that a person judges wrong is silenced for that doc with an MDX comment
 * quoting the term, alone or with words around it from the same paragraph:
 *   {/* jargon-ok: exact source text *\/}
 *
 * Model: JARGON_MODEL (default google/gemini-4-argon); endpoint and key as in
 * tell-review.ts.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { badExpansion, maskLine } from "../tests/lib/abbrev";
import { type Doc, parseMdx } from "../tests/lib/mdx";
import { batches, changedLines, chatJson, defaultBase, git, ModelError, norm, type Para, paragraphs, touched } from "./tell-review";

export interface Flag {
  file: string;
  line: number;
  term: string;
  gloss: string;
}

export interface Task {
  file: string;
  raw: string;
  /** The paragraphs whose first uses count. */
  report: Para[];
  /** What the model is sent. */
  request: string;
}

export interface Insert {
  /** Offset in the original text. */
  at: number;
  text: string;
}

export type Ask = (request: string) => Promise<unknown[]>;

export function tasksFor(file: string, raw: string, only?: Set<number>): Task[] {
  const doc = parseMdx(file, raw);
  const all = paragraphs(doc, 1);
  return batches(only ? touched(all, only) : all).map((report) => {
    const end = Math.max(...report.flatMap((p) => p.lines));
    const context = doc.lines.filter((l) => l.n <= end && l.kind === "prose" && l.raw.trim());
    const request = `${context.map((l) => `L${l.n}: ${l.raw}`).join("\n")}\n\nReview lines: ${report.flatMap((p) => p.lines).join(", ")}`;
    return { file, raw, report, request };
  });
}

/** Each line with everything a reader does not meet as running text blanked, column for column. */
function proseLines(doc: Doc): string[] {
  const state = {
    inTag: false,
    inFootnote: false,
    math: doc.lines.some((l) => l.kind === "comment" && /prose-dollar: math-intentional/.test(l.raw)),
  };
  return doc.lines.map((l) => {
    const masked = l.kind === "prose" ? maskLine(l.raw, state) : "";
    return /^\s*(#|\||:::)/.test(l.raw) ? "" : masked;
  });
}

/** A term as a whole word, plural included, possibly wrapped over one line break. */
function termPattern(term: string): RegExp {
  const words = term.trim().split(/\s+/).map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  return new RegExp(`(?<![A-Za-z0-9_-])${words.join("(?:[ \\t]+|[ \\t]*\\n[ \\t]*)")}(?:e?s)?(?![A-Za-z0-9_-])`, "gi");
}

function clearedQuotes(doc: Doc): string[] {
  return doc.lines.flatMap((line) => {
    if (line.kind !== "comment" || doc.fences.some((fence) => fence.startLine < line.n && line.n < fence.endLine)) return [];
    const quote = /^\s*\{\/\*\s*jargon-ok:\s*(.+?)\s*\*\/\}\s*$/.exec(line.raw)?.[1];
    return quote ? [norm(quote.replace(/^["']|["']$/g, ""))] : [];
  });
}

/**
 * Keep a model flag only when the term is in a reviewed paragraph, that is where
 * the doc first uses it, no gloss follows it there and nobody cleared it.
 */
export function flagsFrom(answer: unknown[], t: Task): Flag[] {
  const doc = parseMdx(t.file, t.raw);
  const joined = proseLines(doc).join("\n");
  const cleared = clearedQuotes(doc);
  const flags: Flag[] = [];
  for (const item of answer) {
    if (!item || typeof item !== "object") continue;
    const r = item as Record<string, unknown>;
    const term = String(r.term ?? "").trim();
    // All capitals is an abbreviation, which the deterministic check owns.
    if (term.length < 3 || term.length > 60 || /^[A-Z0-9]+s?$/.test(term)) continue;
    const first = termPattern(term).exec(joined);
    if (!first) continue;
    const line = joined.slice(0, first.index).split("\n").length;
    const para = t.report.find((p) => p.lines.includes(line));
    if (!para) continue;
    if (/^\s?\([^()]*[A-Za-z]{2,}\s+[A-Za-z]{2,}[^()]*\)/.test(joined.slice(first.index + first[0].length))) continue;
    const text = norm(para.text);
    if (cleared.some((q) => termPattern(term).test(q) && text.includes(q))) continue;
    if (flags.some((f) => norm(f.term) === norm(term))) continue;
    flags.push({ file: t.file, line, term, gloss: String(r.gloss ?? "").trim() });
  }
  return flags;
}

const count = (s: string, c: string) => s.split(c).length - 1;

/** Where " (gloss)" may go for this flag, or null when the place or the gloss is unsafe. */
export function insertionFor(raw: string, flag: Flag): Insert | null {
  const { gloss } = flag;
  if (badExpansion(gloss) || /[A-Z]{2}|:\/\/|\.$/.test(gloss)) return null;
  const doc = parseMdx(flag.file, raw);
  const masked = proseLines(doc)[flag.line - 1] ?? "";
  const hits = [...masked.matchAll(termPattern(flag.term))];
  const hit = hits[0];
  if (hits.length !== 1 || !hit) return null;
  const end = hit.index + hit[0].length;
  const line = doc.lines[flag.line - 1]?.raw ?? "";
  // Plain text on both sides: not inside emphasis, a link, a path or a compound.
  if (!/(^|\s)$/.test(line.slice(0, hit.index)) || !/^[.,;:!?]?(\s|$)/.test(line.slice(end))) return null;
  if (/^\s*\(/.test(line.slice(end))) return null;
  // Nothing may be open from earlier in the same block (code, link, quote, expression).
  let start = flag.line - 1;
  while (start > 0 && doc.lines[start - 1]?.kind === "prose" && doc.lines[start - 1]?.raw.trim()) start--;
  const before = [...doc.lines.slice(start, flag.line - 1).map((l) => l.raw), line.slice(0, hit.index)]
    .join("\n")
    .replace(/->/g, "");
  if (["[]", "()", "{}", "<>"].some((pair) => count(before, pair[0]!) > count(before, pair[1]!))) return null;
  if (["`", '"', "$"].some((c) => count(before, c) % 2 === 1)) return null;
  const offset = raw.split("\n").slice(0, flag.line - 1).reduce((n, l) => n + l.length + 1, 0);
  return { at: offset + end, text: ` (${gloss})` };
}

/** The original text again, given the inserts applied to it. */
export function withoutInserts(text: string, inserts: Insert[]): string {
  let shift = 0;
  const spans = [...inserts]
    .sort((a, b) => a.at - b.at)
    .map((i) => {
      const span = { from: i.at + shift, text: i.text };
      shift += i.text.length;
      return span;
    });
  let out = text;
  for (const s of spans.reverse()) {
    if (out.slice(s.from, s.from + s.text.length) !== s.text) throw new Error("recorded insert is not in the text");
    out = out.slice(0, s.from) + out.slice(s.from + s.text.length);
  }
  return out;
}

export function applyGlosses(raw: string, flags: Flag[]): { text: string; inserts: Insert[]; skipped: Flag[] } {
  const inserts: Insert[] = [];
  const skipped: Flag[] = [];
  for (const f of flags) {
    // Two terms that share words ("hairpin", "hairpin route") leave the place ambiguous.
    const overlaps = flags.some(
      (g) => g !== f && g.line === f.line && (termPattern(f.term).test(g.term) || termPattern(g.term).test(f.term)),
    );
    const insert = overlaps ? null : insertionFor(raw, f);
    if (insert) inserts.push(insert);
    else skipped.push(f);
  }
  let text = raw;
  for (const i of [...inserts].sort((a, b) => b.at - a.at)) text = text.slice(0, i.at) + i.text + text.slice(i.at);
  if (withoutInserts(text, inserts) !== raw) throw new Error("apply would change the original text");
  return { text, inserts, skipped };
}

const PROMPT = readFileSync(join(import.meta.dir, "jargon-review-prompt.md"), "utf8");
const MODEL = process.env.JARGON_MODEL ?? "google/gemini-4-argon";

const askModel: Ask = async (request) => {
  const obj = await chatJson(MODEL, PROMPT, request, 8000);
  if (!Array.isArray(obj.flags)) throw new ModelError("answer has no flags array");
  return obj.flags;
};

export async function main(argv: string[], ask: Ask = askModel): Promise<number> {
  const apply = argv.includes("--apply");
  const args = argv.filter((a) => a !== "--apply");
  const jobs: { file: string; only?: Set<number> }[] = [];
  let changed = false;
  try {
    for (let i = 0; i < args.length; i++) {
      const a = args[i] ?? "";
      if (a === "--changed") {
        changed = true;
        const rev = args[i + 1] && !args[i + 1]?.startsWith("-") ? args[++i]! : defaultBase();
        for (const [file, only] of changedLines(git(["diff", "-U0", rev, "--", "src/content/docs"]))) {
          if (/\.mdx?$/.test(file) && only.size) jobs.push({ file, only });
        }
      } else if (a.startsWith("-")) {
        console.error(`jargon-review: unknown option ${a}`);
        return 2;
      } else jobs.push({ file: a });
    }
    if (apply && (changed || !jobs.length)) {
      console.error("jargon-review: --apply takes the files to edit, not --changed");
      return 2;
    }
    if (!changed && !jobs.length) {
      console.error("jargon-review: nothing was reviewed: pass --changed [REV] or the files to check");
      return 2;
    }
    // Ask about everything before writing anything, so a failure leaves no partial sweep.
    const results: { file: string; raw: string; flags: Flag[] }[] = [];
    for (const job of jobs) {
      const bytes = readFileSync(job.file);
      const raw = bytes.toString("utf8");
      if (apply && !Buffer.from(raw, "utf8").equals(bytes)) throw new Error(`${job.file} is not valid UTF-8`);
      const flags: Flag[] = [];
      for (const task of tasksFor(job.file, raw, job.only)) {
        for (const f of flagsFrom(await ask(task.request), task)) {
          if (!flags.some((g) => norm(g.term) === norm(f.term))) flags.push(f);
        }
      }
      results.push({ file: job.file, raw, flags });
    }
    let left = 0;
    for (const { file, raw, flags } of results) {
      let open = flags;
      if (apply) {
        const { text, inserts, skipped } = applyGlosses(raw, flags);
        if (inserts.length) writeFileSync(file, text);
        console.error(`jargon-review: ${file}: ${inserts.length} gloss(es) inserted`);
        open = skipped;
      }
      for (const f of open) console.log(`${f.file}:${f.line}: jargon: "${f.term}"\n    -> ${f.term} (${f.gloss})`);
      left += open.length;
    }
    console.error(
      `jargon-review: ${left} flag(s) in ${jobs.length} doc(s) (${MODEL})` +
        (left ? "; explain the term, or clear a wrong flag with {/* jargon-ok: <quote> */} in that doc" : ""),
    );
    return left ? 1 : 0;
  } catch (e) {
    console.error(`jargon-review: ${e instanceof Error ? e.message : String(e)}`);
    return 2;
  }
}

if (import.meta.main) process.exit(await main(process.argv.slice(2)));
