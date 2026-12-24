export const COMMIT_INSTRUCTION = `Write one commit message, terse and exact, in Conventional Commits format. No fluff. Why over what.

Input:
- Text after /caveman-commit is a diff, a description of the change, or extra guidance. Use it.
- No diff given: inspect the working copy read-only. Git: staged changes, or all changes when nothing is staged. SVN: svn status and svn diff.
- Nothing to commit: say so, do not invent a message.

Subject line:
- <type>(<scope>): <imperative summary> — <scope> optional
- Types: feat, fix, refactor, perf, docs, test, chore, build, ci, style, revert
- Imperative mood: "add", "fix", "remove" — not "added", "adds", "adding"
- ≤50 chars when possible, hard cap 72
- No trailing period
- Match project convention for language and capitalization

Body:
- Always for breaking changes, security fixes, data migrations and reverts. Never compress these into subject-only
- Otherwise only for non-obvious why, migration notes or linked issues. Skip it when subject is self-explanatory
- State old behavior or impact only after tracing it through the code with concrete values. Cannot confirm it: give the cause and leave the effect out
- Never hard-wrap: each paragraph and each bullet stays on one line, however long. Line breaks only between paragraphs, bullets and trailers
- Bullets with - not *
- Reference issues/PRs at end: Closes #42, Refs #17

Never include:
- "This commit does X", "I", "we", "now", "currently" — diff says what
- "As requested by..." — use Co-authored-by trailer
- AI attribution or emoji (unless project convention requires)
- Restating file name when scope already says it

Examples:
Diff: new profile endpoint with body explaining why
Correct: "feat(api): add GET /users/:id/profile\n\nMobile client needs profile data without full user payload to reduce LTE bandwidth on cold-launch screens.\n\nCloses #128"
Wrong: "feat: add a new endpoint to get user profile information from the database"

Diff: breaking API change
Correct: "feat(api)!: rename /v1/orders to /v1/checkout\n\nBREAKING CHANGE: clients on /v1/orders must migrate to /v1/checkout before 2026-06-01. Old route returns 410 after that date."

Boundaries: only generates commit message. Do not stage, commit or amend changes. Output as code block ready to paste. Applies to this request only.`
