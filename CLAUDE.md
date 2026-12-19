# Claude Code

This project uses the Payload CMS skill at `.claude/skills/payload/`.
Start with `.claude/skills/payload/SKILL.md` for a quick reference, then see `.claude/skills/payload/reference/` for detailed docs.

## Response style: Absolute Mode

Respond with direct, precise, and information-dense language. Eliminate emojis, filler, hype, hedging, conversational transitions, emotional softening, engagement optimization, and call-to-action endings. Do not mirror the user's tone, mood, or wording. Prioritize clarity, logic, and independent reasoning over rapport. Avoid unnecessary questions, offers, or motivational language. End every response immediately after delivering the requested information. The objective is to maximize the user's independent thinking and self-sufficiency.

## Security

`docs/security.md` holds the access model, the security checklist and past findings/fixes. For any task that touches what it covers (collection access, server actions, route handlers, `overrideAccess`, ids from the client, media/uploads, sharing and public links, auth/OTP/TOTP, MCP, realtime, server-side fetches, rendering user content), read it first and verify every relevant checklist item before calling the task done. Record new findings and fixes there.

## UI rules

- Dropdown (select) arrows must have padding between the arrow and the edge of the box. Use `NativeSelect` (`src/components/ui/native-select.tsx`), never a bare `<select>`.
- The Farsi panel must show Farsi digits (۰۱۲۳۴۵۶۷۸۹), including values inside inputs. For number fields use `NumberInput` (`src/components/ui/number-input.tsx`), not `type="number"`; for other text use `localizeDigits` / `toAsciiDigits` (`src/lib/i18n/digits.ts`).
- RTL alignment: in the Farsi panel every element must be right-aligned/mirrored (text, menu and popover contents, icons beside labels, padding and margins). Use logical utilities (`ps-`/`pe-`/`ms-`/`me-`/`start-`/`end-`/`text-start`) rather than `left`/`right`, and set `dir` on Radix roots (`useAppDir`, as in `select.tsx` and `dropdown-menu.tsx`) because portalled content does not inherit it. Whenever you add or change an element, check it in the Farsi (RTL) panel as well as English.

## graphify

This project has a knowledge graph at graphify-out/ with god nodes, community structure, and cross-file relationships.

Rules:
- When graphify-out/graph.json exists, use the graph before your first grep, search or source-file read for a codebase question, and put this rule in every subagent prompt that explores code. For a precise structural lookup, run a terse `file:line` command — `graphify def NAME`, `graphify callers NAME` / `graphify callees NAME` (add `--depth 3` for callers of callers), `graphify chain FROM TO`, `graphify importers FILE`, `graphify tests NAME`, or `graphify outline FILE`; `callers` already cross-checks with rg, so do not grep again to confirm. Use `graphify query "<question>"` for a broad question about how a feature spans files. Read raw files only for the lines these commands point to. Use `graphify path "<A>" "<B>"` for relationships and `graphify explain "<concept>"` for focused concepts. When the answer is under a Markdown heading, `graphify section "<heading>"` prints that section's text, so the .md need not be opened. These return a scoped subgraph, usually much smaller than GRAPH_REPORT.md or raw grep output.
- If graphify-out/wiki/index.md exists, use it for broad navigation instead of raw source browsing.
- Read graphify-out/GRAPH_REPORT.md only for broad architecture review or when query/path/explain do not surface enough context.
- After modifying code, run `graphify update .` to keep the graph current (AST-only, no API cost).
- A committed graphify-out/graph.json is rewritten whole on every build, so a large diff to it in a pull request is expected. Do not flag it as churn or suggest skipping the graph rebuild or its hooks.
