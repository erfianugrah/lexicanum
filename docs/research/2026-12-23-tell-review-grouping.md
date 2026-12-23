# tell-review: the verdict depends on the paragraphs in the same request

Date: 2026-12-23. Card: lexicanum#181. Script and result:
`raw/2026-12-23-tell-review-grouping/`. Model google/gemini-4-argon through
OpenRouter, temperature 0, seed 7, the committed prompt.

## Question

On 2026-12-18 a local `check:tells` run passed paragraphs that CI then flagged
(runs 23102 and 23107). The gate sent only the edited paragraphs, together, so
the request changed with the diff base.

## Material

- Sheet: the 30 paragraphs hand-labelled on 2026-11-19. P05, P11 and P15 hold a
  real tell.
- Push: the 61 paragraphs CI run 23102 reviewed in
  `small-cluster-operations-gotchas.mdx`. No hand labels.

## Results

Ten repeats of one request (inline probe, output recorded on the card):

- Line 71, "A job can succeed and write nothing useful.": flagged 10 of 10 alone,
  0 of 10 inside the 61-paragraph request.
- Line 41, "Since then, this cluster follows three rules:": 9 of 10 alone, 10 of
  10 inside the 61.

Two runs per grouping (`result.json`):

| Set | Paragraphs per request | Flagged, run 1 | Flagged, run 2 | USD per run |
|---|---|---|---|---|
| Sheet | 1 | 5 7 11 15 17 21 23 25 29 | 3 5 11 15 17 25 29 | 0.221 |
| Sheet | 10 | 5 11 17 25 29 | 5 11 17 25 29 | 0.034 |
| Push | 1 | 18 41 51 69 71 | 18 41 51 71 | 0.369 |
| Push | 10 | 51 71 | 51 71 | 0.056 |

On the sheet, ten per request finds two of the three real tells (P15 is missed)
with three other flags. One per request finds all three with four to six other
flags, and the two runs disagree.

## Decision

Cut each doc into groups of ten from the top, before picking the edited
paragraphs. Send every group that holds an edit, and count only flags on edited
paragraphs. A local run and CI on the same tree then send the same request.
`tests/tell-review.test.ts` checks that.

A second ask per flag was rejected because repeats of one request mostly agree.
A seed was already set. A file of cleared paragraphs would hide the cause.

## Limits

- One model, one day, 91 paragraphs, two runs per grouping.
- CI on 2026-12-18 flagged line 71 inside the 61-paragraph request and today's
  runs did not, so answers also change between days. Grouping does not fix that.
- Inserting a paragraph moves every later group boundary in that doc.
- The old and new gate were not compared end to end on the 2026-12-18 commit.
