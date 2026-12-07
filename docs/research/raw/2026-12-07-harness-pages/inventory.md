# Harness pages inventory, 2026-12-07

Source of truth read in this pass (the private dotfiles repo, paths relative
to it, plus two tool repositories):

- `AGENTS.md` (whole), `docs/harness-wiring.md` (lines 1-310, 649-850 read; the
  rest by grep), `docs/pi-extensions.md` (delegation ladder and cost-guard
  entries, lines 895-965), `.pi/agent/rules/AGENTS.md` (in context), the
  `.pi/agent/prompts/tool-routing.md` (whole), `docs/plans/2026-12-05-one-rules-file.md`
  (whole), `docs/plans/2026-12-05-claude-code-driver.md` (lines 1-260),
  `.pi/agent/docs/pi-to-claude-code-port.md` (port ledger, lines 285-445),
  `.pi/agent/skills/foreman/SKILL.md` "Model use", `.pi/agent/skills/self-correcting-loop/`
  (SKILL.md head, "Claude backend", `docs/backends.md`), the secretctl
  repository's `AGENTS.md` "ssh-load", the resume tool's `AGENTS.md` (head;
  current release v0.8.1 on its line 8).
- `git log --since=2026-11-15` = 1287 commits; the harness-behaviour ones were
  read by subject, the decisive ones by `git show`.

Counts measured 2026-12-07 on the dotfiles checkout at HEAD:

| Count | Value | How |
|---|---|---|
| top-level pi extensions | 116 `.ts` plus 3 directory extensions (`lsp/`, `session-fts/`, `session-ledger/`) | `ls .pi/agent/extensions/*.ts`, `ls -d */` |
| `lib/` files | 211, of which 146 `*-core.ts` | `ls lib/*.ts` |
| pi skills | 105 top-level plus 9 under `skills/work/` = 114 with a `SKILL.md` | `ls skills/*/SKILL.md skills/work/*/SKILL.md` |
| skills linked into Claude Code | 108 of 114, 0 dangling, plus the real `lsp-servers` directory; not linked: comfyui, discordctl, lora-train, memledger, mnemosyne, whisper | symlink loop |
| Claude Code hook scripts wired | 45 unique scripts across 11 events | `jq` over `.claude/settings.hooks.json` |
| toolkit MCP tools | 30 `server.registerTool` in `toolkit.ts` | `rg -c`; names listed |
| claude.ai connector subset | 11 tools (`remote.ts`; harness-wiring) | read |
| LSP servers in Claude Code's `.lsp.json` | 19 | `jq length` |
| MCP servers registered from pi's `mcp.json` | 4 (`research terraform shadcn ghidra`) | `install.sh` line 30 |
| shared rules file | 57,561 bytes; `tool-routing.md` 13,048 bytes (pi-only); `APPEND_SYSTEM.md` one pointer line | `wc -c` |

## Rows

Action key: edit = page edited this pass; no change = checked, nothing wrong
that this card covers; needs owner = see the last section.

| Page | Stale claims found (quoted) | Current truth (source) | Action |
|---|---|---|---|
| `reference/one-rule-set-two-agent-harnesses` | "read as of 2026-10-20, with counts ... 81 shared cores, 26 MCP tools, 22 hook scripts, 74 promoted skills" | 146 cores of 211 lib files, 30 tools, 45 hook scripts, 108 of 114 skills (counts above) | edit: lede, provenance, TL;DR, topology, counts, evidence rows |
| same | "Two prose rules files (`tool-routing.md`, `APPEND_SYSTEM.md`) are mirrored by hand into one (`CLAUDE.md`)"; "A change to a mirrored rule lands in both copies"; "Hand-synced rules: one prose file, two harnesses" section; decision-guide step 6 "Hand-synced to both rules files" | one shared file `.pi/agent/rules/AGENTS.md`; `.claude/CLAUDE.md` is a relative symlink to it; pi prepends it via `tool-routing.ts`; `<!-- rules:process -->` marker, `claude-code-only` blocks, a canary token; the two pi files keep pi-only text (`docs/plans/2026-12-05-one-rules-file.md`; `AGENTS.md` "Claude Code wiring") | edit: section rewritten |
| same | "Harness B has no equivalent of pi's `message_end` hook ... A credential the model echoes in its reply reaches the transcript on disk unmasked." and "Losses: ... masking of the model's own reply" | a Claude Code mod masks registered values in the model's text blocks through a `session.append` hook; stored row and resume read are masked; thinking and tool_use blocks are not; fails open (`docs/harness-wiring.md` "Reply mask", 2026-12-06). Conflict: the shared rules file still says "in Claude Code it cannot" | edit; conflict listed under needs owner |
| same | "pi's `runaway-turn-guard.ts` ... stay pi-only" | kill half ported as a mod (2026-12-06); `/cache-breaks`, undo guard, `/aside`, `/yank`, bookmarks, inline `!{cmd}` also ported | edit |
| same | no mention of Claude Code as driver, mods, scout, detached-worker CLI, memory store | AGENTS.md "What's running here", plan 2026-12-05 | edit: new section "Claude Code as the driver" |
| same | "3 MCP servers ... (`research`, `terraform`, `shadcn`)"; "12 language servers in `.lsp.json`" | 4 servers incl. ghidra; 19 LSP servers generated from pi's table; official LSP plugins tracked off | edit |
| `reference/pi-harness-journey` | "from 2025-03 to 2026-10"; "Claude Code came back as a second harness on 2026-07-22"; graph "pi (primary)" / "Claude Code (second harness)" | Claude Code is the interactive driver on the dev box from 2026-12-05 and the only harness on the Mac; pi runs workers, loops, foreman waves, multi-model review | edit: lede, TL;DR, timeline graph, new section, layout graph labels |
| same | "As of 2026-10-31 it holds 99 pi extensions, 88 shared library files (73 of them `-core.ts` cores) and 91 skills, 77 of them linked into Claude Code" | 119 extensions (116 + 3 dirs), 211 lib files (146 cores), 114 skills, 108 linked (2026-12-07) | edit: new dated counts, old ones kept as dated history |
| same | "The tool-routing rules (about 43 KB) are prepended ... Both are mirrored by hand into `.claude/CLAUDE.md`" ("Prompt fragments", "Routing rules shape every request") | one shared rules file (57,561 bytes) plus pi-only `tool-routing.md` (13,048 bytes) | edit |
| same | "opencode retired 2026-08-15" timeline | still true; add 2026-11-24 opencode-zen removed from pi's auth; 2026-12-04 pi moved to the ChatGPT plan (`openai-codex/gpt-6.2-sol`) and stopped using Anthropic models | edit (dated additions) |
| `reference/agent-model-routing` | TL;DR "interactive session starts on ... `deepseek/deepseek-v4-pro` on OpenRouter"; "`PI_BG_DEFAULT_MODEL='anthropic/claude-sonnet-5-5'`"; tier tables with gemini-4-argon, sonnet/opus backups | `settings.json`: `openai-codex/gpt-6.2-sol`, thinking high; `enabledModels` = sol, astra, deepseek-v4-pro, gemini-4-carbon, kimi-k3.1-pro, llmc qwen38-swift-ninfer; `PI_BG_DEFAULT_MODEL='openai-codex/gpt-6.2-sol'`; "never from pi: anthropic/*"; worker floor Sol since 2026-12-04; delegation ladder sol -> claude/sonnet -> deepseek-v4-pro (2026-12-06); codex ends 2027-01-04 by default; `codex-limit-recorder` (`tool-routing.md` "Model tiers"; `docs/pi-extensions.md`; `.zshrc`; commit of 2026-12-04) | edit: dated update block, TL;DR, tables corrected; history rows kept |
| `reference/agent-subagents-and-worktrees` | scoped to pi workers only ("The pi harness runs parallel work through four worker kinds"); "Workers never run mutating git (2026-10-20)" | Claude Code side: detached-worker CLI (`launch`, `run`, `wait`, `follow`, `ls`, `kill`, `steer`, `limits`), a bg mod (rows `bg:job`, `bg:worker`, `bg:watch`), `scout` read-only subagent (Sonnet, no Edit), subagent wall-clock budget and opt-in spend cap, Claude Code subagent refused mutating git, `/aside` as `/btw` (`docs/harness-wiring.md`; port ledger rows task, btw, lineage) | edit: new section "From Claude Code" and a TL;DR bullet |
| `reference/agent-guard-extensions` | "Both harnesses load AGENTS.md / CLAUDE.md from the startup directory" (true); catalogue pi-only; "What they do not catch: ... the harness exposes no hook that can mutate an assistant message" | Claude Code ports of the guards (port ledger): git gate returns `ask` in attended sessions, subagent refused mutating git; epistemic guard also gates commit and PR text; cd-agents-reload; tool-guard rules; unattended hooks; reply mask via a mod | edit: new dated section "Claude Code ports", one line in the limits list |
| `reference/agent-memory-store` | search tools as seven separate tools ("serves seven tools"); no mention of the tracked memory store | one `memledger_search` tool with `kind=` (messages, semantic, ledger, memories, sessions) plus `role` and `project` filters, `read_session`, `list_sessions` (leaves out subagent sessions), message search hides injected rules and memory text; the tracked curated memory store is a separate private git repo read and written by a `memory` tool in both harnesses and loaded at session start (`docs/pi-to-claude-code-port.md` rows memledger, memory; `AGENTS.md` "Where things DON'T live") | edit: dated section |
| `reference/foreman-agent-waves` | "Starting cards on sonnet landed in 2.0 rounds" (measured 2026-11-23, still true as a measurement); `ladder` in provenance | wave coders default ladder `openai-codex/gpt-6.2-sol`, `claude/sonnet`, `openrouter/moonshotai/kimi-k3.1-pro` since 2026-12-06; floor is Sol (was Sonnet until 2026-12-04); `claude/` rung needs a loop built with the Claude backend (foreman SKILL "Model use") | edit: dated note beside the measurement |
| `reference/self-correcting-agent-loop` | "Each iteration is a fresh agent turn (a fresh `pi -p`)" | `backend: "claude"` runs `claude -p`; a `claude/<alias>` rung in a ladder (2026-12-06); bwrap jail for it (loop SKILL "Claude backend and the macOS jail", `docs/backends.md`) | edit: dated note |
| `reference/agent-skills-system` | "Across the 84 top-level skills ... 91 skills"; "74 of the 84 skills reach Claude Code"; "since pi is the primary harness" | 105 top-level + 9 work = 114; 108 linked; skill source tree is still `.pi/agent/skills/` | edit: dated counts, wording |
| `reference/resume-agent-sessions` | "Claude Code sessions and a second host are not done: neither is logged in on this machine, so those halves wait for the Mac." | the Claude Code half exists: host-authorized native bundles, Claude bundle listing and restore (same host in place, other host forks, no merge); current release v0.8.1 per the tool's `AGENTS.md` (2026-11-29/30 commits) | edit: dated note replacing the sentence |
| `reference/agent-git-without-prompts` | prompt counts and replay are 2026-10-20 measurements, still true | Claude Code git gate: attended session gets `ask` with the deny wording, subagent and unattended session deny (port ledger row git-gh-gate) | edit: one dated paragraph |
| `reference/agent-prune-and-prompt-cache-replay` | measurement page, dated 2026-11-20, pi only | no behaviour change found since | no change |
| `reference/agent-context-and-prompt-cache` | measured on pi with deepseek-v4-pro (dated); standing-context numbers "193.6 KB system prompt" | system prompt now smaller/different after the rules merge (not re-measured) | no change; the page states its measurement date and subject. Re-measure listed under needs owner |
| `reference/kanban-board-for-coding-agents` | board described as the work queue; no mention of the rules that make it the only pending list | claim-before-start, stop at In Review, uncarded guard, session titles from claims (`.pi/agent/rules/AGENTS.md` "Open work lives on the Vikunja board"; `docs/harness-wiring.md` session-title) | edit: dated section |
| `reference/how-this-site-is-written` | "A harness guard blocks git mutations from delegated agents" | still true; now also in Claude Code | edit: one clause |
| `reference/labelling-ai-use-in-your-own-work` | dated 2026-11-08 measurements; "pi, Claude Code, opencode and claude.ai chats" | unchanged | no change |
| `reference/agent-secret-guard` | "primary harness" / "second harness" used throughout; "The second harness exposes a pre-tool hook that can deny and a post-tool hook that can only append context" | roles: primary = pi, second = Claude Code in this page's usage; Claude Code now rewrites tool output (`updatedToolOutput`, live 2026-10-20) and masks the model's reply through a mod (2026-12-06) | edit: dated note defining the labels and correcting the ceiling |
| `reference/secretctl` | "Five verbs ... Four verbs" read 2026-09-29 | `ssh-load` added 2026-12-07; also present in source and not on the page: `unset`, `rotate`, `copy`, `age`, `register`, `unregister`, `exclude`, `lint`, `doctor`, `version` | edit: `ssh-load` section; remaining verbs under needs owner |
| `guides/secretctl-registry-and-coverage` | "primary/second harness" not used; registry steps | `ssh-load` map is a registry-adjacent file; no wrong claim found | no change |
| `guides/secretctl-rotation` | "As of 2026-09-29, in the primary harness only, a hook also forces a refresh after a command that ran `secretctl set`" | `rotate` verb exists (2026-11-23 commits); the primary-harness wording refers to pi | edit: clarify which harness; `rotate` under needs owner |
| `reference/agent-sessions-from-a-phone` | "for someone who runs pi ... in tmux", last checked 2026-12-02 | the dashboard lists Claude Code sessions since 2026-12-05 (driver plan, queue item 4, v0.25.0, read-only listing, view, send) | edit: one dated sentence |
| `guides/agent-leak-gates` | no harness dependence stated | none | no change |
| other pages naming pi, Claude Code, opencode, tool-routing (`docs-over-ssh`, `self-hosted-research-stack`, `llmc-single-gpu-stack`, `qwen38-agentic-tuning`, `house-ui-identity-as-tooling`, `agent-assisted-reverse-engineering`, `agent-image-generation-and-lora-training`, `self-hosted-transcription-for-agents`, `agent-secret-guard`, hardware and network pages) | grep for default-model, second-harness and tool-routing claims | no wrong claim about the harness roles found beyond the rows above | no change (grep only; not read end to end, see coverage) |

## Needs owner

1. The shared rules file says masking of the model's own messages "in Claude
   Code ... cannot" happen. `docs/harness-wiring.md` and the port ledger say
   the pi-parity mod does it (2026-12-06), fails open, and has "not live-run
   through the real mod yet (tests stand in for the engine)". The page says
   the mod masks and names the open check. Fix whichever file is stale.
2. `reference/secretctl` predates ten verbs (`unset`, `rotate`, `copy`, `age`,
   `register`, `unregister`, `exclude`, `lint`, `doctor`, `version`) plus the
   `sshyaml`, `yaml`, `toml` and `systemdcreds` schemes. This pass adds
   `ssh-load` only; a full re-read of that page is a separate task.
3. `reference/agent-context-and-prompt-cache` quotes a 193.6 KB system prompt
   and 139 tools from before the rules merge. The rules merge changed pi's
   prompt (72.9k to 63.9k bytes full mode per the plan) but the page's number
   is from a different measurement; re-measuring needs a live pi capture.
4. Naming: this pass follows the repo's public-surface rule and refers to the
   background-worker CLI, the mods and the dashboard by role, not by their
   private names. Say if the corpus should name them.
5. Counts on the two series-hub pages are as of 2026-12-07 and drift weekly
   (116 extensions on 2026-12-07 against 115 counted on 2026-12-06). They are
   dated in the text; there is no ratchet for them.

## Coverage

17 candidate pages read or grepped; of those, pages read in full: 6
(`one-rule-set-two-agent-harnesses`, `pi-harness-journey`, `agent-model-routing`,
`agent-subagents-and-worktrees`, `kanban-board-for-coding-agents` lines 200-275
only, `reference/secretctl` lines 56-120 and 181-232). The rest by headings,
introductions and targeted grep for roles, counts and model names; a stale
claim in an unread section of those pages is possible.

## Result of the pass (appended at the end)

Edited (all uncommitted): `reference/one-rule-set-two-agent-harnesses`,
`reference/pi-harness-journey`, `reference/agent-model-routing`,
`reference/agent-subagents-and-worktrees`, `reference/agent-guard-extensions`,
`reference/agent-memory-store`, `reference/foreman-agent-waves`,
`reference/self-correcting-agent-loop`, `reference/agent-skills-system`,
`reference/resume-agent-sessions`, `reference/agent-git-without-prompts`,
`reference/kanban-board-for-coding-agents`, `reference/how-this-site-is-written`,
`reference/agent-secret-guard`, `reference/secretctl`,
`reference/agent-sessions-from-a-phone`, `guides/secretctl-rotation`.
No change: `agent-prune-and-prompt-cache-replay`, `agent-context-and-prompt-cache`,
`labelling-ai-use-in-your-own-work`, `guides/secretctl-registry-and-coverage`,
`guides/agent-leak-gates`.

Additional source-doc drift found (needs owner):

6. The port ledger row for `skill-guard` says "PreToolUse additionalContext"; the
   hook header says it DENIES the first call and the retry passes (changed
   2026-12-06). The page follows the hook header.
7. The port ledger row for `ascii-punctuation-guard` says code files and Bash
   still deny; the hook header says code payloads are folded since 2026-12-06
   (Bash still denies). The page follows the hook header.
8. Four extensions are unlisted and undescribed on `pi-harness-journey`:
   `batch-race-guard.ts`, `queue-up-dequeue.ts`, `settings-git-refresh.ts`,
   `write-audit.ts` (headers read, not written up).
9. `scripts/skills-lint.py` was removed 2026-12-02 (`garden skills-lint`); the
   older measurement figures on the skills page still come from the script and
   say so.
10. Pages not read end to end (coverage): `agent-guard-extensions` (read
    lines 41-120, 535-660), `agent-memory-store` (72-135, 683-770),
    `foreman-agent-waves` and `self-correcting-agent-loop` (heads and greps),
    `agent-skills-system` (heads, 175-182, the skill-guard section),
    `resume-agent-sessions` (heads and 145-162), `agent-git-without-prompts`
    (heads and 263-280), `agent-secret-guard` (greps and 180-232, 429-445).
