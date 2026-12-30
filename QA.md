# CarbonCode verification

## 1.0.0 (29 December 2026)

This historical record distinguishes local tests from the Mozilla-approved self-distributed Firefox package.

- Node.js: 87 of 87 tests passed; Python: 4 of 4.
- Runtime ZIPs for Firefox and Chromium and the reviewer source archive were built and verified. Rebuilding the runtime ZIPs from that source produces identical archives.
- Firefox 162.0.2: temporarily installed the exact unsigned Firefox ZIP in an isolated profile, verified persisted light theme and Mint, and confirmed the styled countdown on the live Codeforces contests page.
- Edge 159: loaded an unpacked Chromium ZIP in an isolated profile, verified settings, injected page styling, isolated custom-event frame and restoring original mode on a controlled fixture. The separate live site attempt did not confirm injection.
- BrowserOS: the existing installed version was observed on the live contests page; this is not evidence that BrowserOS installed the candidate.
- Physical phone testing and all profile charts/contest routes on real devices remain separate checks.
- The original pending listing used the previous Firefox ID. The owner selected a new identity for self-distribution; the manifest is version 1.0.0.

Changes preserve readable runtime files, narrow Codeforces-only host access, and no dependency on a server owned by the extension.

Mozilla approved the new 1.0.0 submission for self-distribution on 29 December 2026 after validation reported 0 errors and 0 warnings. The downloaded signed XPI was verified: all 25 non-manifest runtime files were byte-identical to the submitted ZIP, the manifest was semantically identical, and a permanent installation in an isolated stock Firefox 162.0.2 restored settings and displayed the live contest countdown. SHA-256: 28079aa0eb3a3dc154bef5bad4dde4896fa527be2d2f129233fd6627f370c06e.

## 1.0.1 (30 December 2026)

- Accepted rows no longer alternate green background colors. Normal and rejected rows preserve their previous colors; hover feedback is unchanged.
- Regression reproduced before the change, then passed after it. Node.js: 90/90 tests; Python packer: 4/4. The script tests/problem_rows.py verified 960 computed-style checks per browser ZIP with real Edge, including parity, both themes, all five accents, multiple widths and representative table fixtures.
- Conflicting phases for the same contest ID are rejected in either order; the last valid cached schedule is retained.
- Runtime/reviewer ZIPs built deterministically and verified. Firefox keeps the approved add-on identity but has a new version, which requires a separate Mozilla review.

## 1.0.2 (30 December 2026)

- Final follow-up to 1.0.1: reproduced a late broker response after system-clock rollback, a cache displayed as fresh while refresh was pending, and a sleeping browser tab displaying an expired cache. All seven new regression tests pass; the stale cache survives a broker timeout or older reply without extending its six-hour lifetime, and rollback during an asynchronous cache read cannot lose upcoming contests. Node.js: 97/97; Python: 4/4; both packaged CSS fixtures: 960/960 checks each; deterministic source and runtime archives verified.
- Version 1.0.1 was approved by Mozilla (0 errors, 0 warnings), so the additional fixes use a new version while retaining the same add-on ID. Do not distribute 1.0.1 as the final fixed package.

## 1.0.3 (30 December 2026)

- Owner-reported composer regression: the native Codeforces jquery.wysiwyg iframe remained white and the notice styling covered links only. Inspected public native CSS and script structure; fixed editor frame, toolbar, drafts and success notice, preserving message markup and off/light mode.
- BrowserOS QA on the real public Codeforces page instantiated its native WYSIWYG in an isolated unsent local test form. Dark frame and notice confirmed; toggling light/dark preserved serialized draft, with no style in message body. Authenticated composer itself was not opened or used.
- Packed extension fixture exercises 30 checks per browser including delayed editor, document rewrite, unrelated iframe, draft markup, light and off restoration.

## 1.0.4 (30 December 2026)

- Restored the four original owner-selected PNG files byte-for-byte, with normal/winter logo switching, the original dark-logo filter, and native site restoration in original mode. No changes to the previously fixed editor, timer/cache, solved rows, or verdict logic.
- Local verification: Node 97/97, Python 4/4, two 960-check row fixtures, two 30-check message-editor fixtures, and two 19-check header fixtures (real image decoding, seasonal switching, motivation toggle, light/off/reenable cleanup).

## 1.0.5 (30 December 2026)

- On the live Codeforces contests page at 1956 CSS px viewport width, native max-width 1200 px prevented the wider layout from changing the body. Removing that restriction in a temporary page-only test yielded 1600 px, without changing browser preferences.
- The scoped CSS fix raises the maximum to 1600 px only in wider mode; stock and original mode retain native dimensions. Packed-browser header/width fixtures passed 32 checks each, including stock, wide dark/light, original mode, seasonal auto before/during/after the date range, native seasonal logo detection, always and never. Node 97/97, Python 4/4, two 960-check row fixtures and two 30-check editor fixtures passed.

## 1.0.6 (30 December 2026)

- Two independent review passes, including six ultra-reasoning reviewers and the coordinating verifier, covered UI, settings, runtime/cache, DOM/profile/verdict, security/privacy and archive/release integrity. The original owner-selected art remains byte-identical.
- Live public Codeforces Home reproduced the floated-image narrow-column problem at 400–410 CSS px. A mobile-only rule restored full-width prose and retained desktop author float and inline icons. The packed mobile fixture tests real image geometry, both themes, stock/roomy, native/off cleanup, classic scrollbars, and native-style message dialog bounds/internal horizontal scrolling. Native authenticated composer was not opened.
- Isolated Firefox 162.0.2 passed prior 166-check mobile fixture and 32-check header fixture; corrected 180-check mobile fixture independently passed in genuine Firefox and real Chromium/Edge for each packed ZIP. Native public profile chart styling and restoration were verified in isolated BrowserOS for unchanged profile modules, not on the authenticated user account. Security review exercised 66 additional adversarial in-memory checks, with no unauthorized fetch or private persistence.
- Targeted regressions: rounds that pass during an API fetch remain eligible after clock rollback, malformed settings retain recoverable fields and off mode until explicit theme selection, archive paths and metadata fail closed, exact signed Firefox GUID enforced.
- Reproduced a lost preference edit by closing an isolated Edge popup while another extension-origin context held the settings lock. Added an authenticated named-setting background broker with serialized merge/write and tests for closed sender, concurrent edits, failures, corrupt values and unauthorized sender.
- Patched Edge closure retest: with a held lock, four edits (light, mint, custom timer, title) persisted after popup closure/release; reopening reflected all four.
- Final local test suite: 107 JavaScript, 5 Python, 1920 computed row, 60 editor, 64 header, 360 responsive mobile checks; both browser ZIPs and deterministic source rebuild verified.


## Auxiliary submission progress regression

- Synthetic background tests verify the shared 2010 ms minimum between network starts, serialized whole-response reads, persistence across background restarts and wall-clock changes, Retry-After (including 600 s), storage failure, and exact owner/contest/problem/practice response matching. No private accounts or live submissions are used.
- Packed-content regression runs each browser ZIP against a real Chromium DOM fixture reproducing native semicolon party IDs, queued and testing states, C1 problem index, stale native text, intermediate native pushes, delayed API final results, PRETESTS, rejudges, hidden tabs, settings off, duplicate/foreign/team rows and a two-minute timeout that survives row replacement. 42 checks per ZIP; the red control without the fallback fails at the first expected request. This is a local DOM simulation, not a live judging or native Firefox/Chrome network test.

## CarbonCode 1.0.7 visual regressions

- Native public blog heading live contrast changed from 1.11:1 to 13.50:1 in dark mode; light and original restore the exact prior inline style. Packed DOM: 100 checks.
- Top and ordinary comments share scoped card styles. Live public pages: 2052 layout checks, preserved native collapse, anchors and vote controls (no votes submitted). Packed DOM: 2330 checks over six widths, both themes, original mode and deep replies.
- Message history and rules notice: 148 packed DOM checks of synthetic native-shaped markup, including both themes and original mode. No private message history was inspected.
- Full local suite for 1.0.7: 116 JavaScript tests, 5 Python build tests and 5066 packed browser DOM checks. Deterministic runtime/source ZIP verification passed. Browser DOM checks use isolated Chromium rendering of each packaged stylesheet/script, not a physical user Firefox session.

## CarbonCode 1.0.8 broad visual and native-control audit

- Anonymous public pages inspected and captured across the home page, top posts/comments, user blogs and entries in Russian/English, profiles, teams, ratings, groups, contests, Gym, problemset, status/standings, catalog, EDU, Help, API and Search. The site login challenge was not solved; authenticated/private pages were not inspected, votes/solutions were not sent. Native-shaped fixtures cover editor and notification states unavailable anonymously.
- Actual installed 1.0.7 reproduced a late blog-heading insertion bug in a routed isolated MV3 fixture; the new listing-only observer fixes it without reload. Dark/light/original restoration and native updates are tested.
- Vectored vote and metadata glyphs preserve native links, state mutations, focus and handlers; 2660 live overlay geometry checks across public blog sections, two themes and five viewport widths showed no misalignment over 0.8px or document overflow. Language badges use vector flags without changing country flags, author images, logos or motivation art.
- Mobile catalog, Gym native filter/search relocation, rating pagination/search header, blog footer, and standings/Search contrast issues were reproduced and fixed. Native forms, links, DOM placement restoration, and original mode are tested.
- Final local suite: 120 JavaScript tests, 5 Python build tests, and 15192 browser DOM assertions across both packaged browser targets and responsive fixtures. Deterministic runtime/source ZIP verification passed. Browser DOM checks use isolated Chromium rendering; public-page screenshots include exact candidate CSS/JS and native-shaped fixtures where specified, not a physical user Firefox/Android session.
