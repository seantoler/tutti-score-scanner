# Code checks

What the code checkers look for, the counts they started from, and the GitHub switches that go with them (Dec 22, 2026).

The checkers read the code and report; they never change it. For now they only report: GitHub runs them on every push and pull request (`.github/workflows/code-checks.yml`), the run stays green whatever they find, and each finding is worked through in its own pull request. Once a checker's count reaches zero, the workflow's `continue-on-error` line for it comes out, so the count can't creep back up.

The starting point before any of this cleanup is kept as the branch `pre-cleanup-2026-12` (main as of pull request #62, commit b7097b4). It is a branch, not a tag, because tags can't be pushed from Claude's workspace; it works the same way as long as nothing is added to it.

## The checkers

Run all four with `npm run checks` in the repo's top folder (after `npm install` there once), or one at a time:

| Command | Checker | What it looks for | Count on Dec 22 |
|---|---|---|---|
| `npm run lint` | ESLint | Likely mistakes: values made and never used, a key written twice in one object, code that can never run. Style (spacing, line length) is left out on purpose. | 2 errors, 9 warnings |
| `npm run typecheck` | TypeScript (`tsc --checkJs`) | Values of the wrong kind passed around. The code stays plain JavaScript: TypeScript only reads it. Engine only for now (`engine/src`). | 21 (20 of one kind: a "log" helper whose default makes the checker think it takes no words; 1 comparison that can never be true, in `sheet-edges.js`) |
| `npm run unused` | Knip | Files, exported functions and packages nothing uses. | 4 exports, 1 package |
| `npm run duplicates` | jscpd | Code copied in more than one place (8 lines or more). | 1 copy, 11 lines (0.1%) |

Each finding goes into the audit (AUDIT.md) with what it means, whether it is real, and the fix.

`npm audit` (npm's own security check) reports 5 "high" warnings, all from one place: `@capacitor/cli`, the Android build tool, uses a reader for Apple settings files (`plist`) that can be made to loop on a crafted file. It runs only on the computer that builds the app, never in the app or on the phone, and only on the project's own files, so it doesn't reach users. It goes away when Capacitor updates that reader.

## GitHub switches (Sean turns these on once)

On github.com/seantoler/tutti-score-scanner → **Settings** → **Advanced Security** (called **Code security** on some accounts):

1. **Dependabot alerts**: on. GitHub warns, at once, when a package the project uses has a known security hole.
2. **Dependabot security updates**: on. GitHub then opens a pull request with the fixed version itself.
3. **Secret Protection** (secret scanning) and **Push protection**: on. GitHub refuses a push that contains a password or key, and warns about any already in the history.
4. **CodeQL analysis** → **Set up** → **Default**. GitHub's own security reader goes through the JavaScript on every pull request and lists anything risky under the Security tab.

All four are free for a public repository. Separately, `.github/dependabot.yml` (in this pull request) asks GitHub for one pull request a month per area when newer versions of the packages come out; those are reviewed and merged like any other.

## Later

- The native Android app's Kotlin code gets its own checkers (Android Lint, detekt, ktlint) when it is written.
- The app's screens (`app/scanner`) join the type check once the engine is at zero.
- A full review with Claude Code's `/code-review --include-pre-existing --include-nits engine/src`, run in Sean's local Claude Code, is a good second opinion next to AUDIT.md.
