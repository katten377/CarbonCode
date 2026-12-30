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
