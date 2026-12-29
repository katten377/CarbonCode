# Verification — CarbonCode 1.0.0 candidate

29 December 2026. This record distinguishes local tests from the Mozilla-approved self-distributed Firefox package. No GitHub release has been published.

- Node.js: 87 of 87 tests passed; Python: 4 of 4.
- Runtime ZIPs for Firefox and Chromium and the reviewer source archive were built and verified. Rebuilding the runtime ZIPs from that source produces identical archives.
- Firefox 162.0.2: temporarily installed the exact unsigned Firefox ZIP in an isolated profile, verified persisted light theme and Mint, and confirmed the styled countdown on the live Codeforces contests page.
- Edge 159: loaded an unpacked Chromium ZIP in an isolated profile, verified settings, injected page styling, isolated custom-event frame and restoring original mode on a controlled fixture. The separate live site attempt did not confirm injection.
- BrowserOS: the existing installed version was observed on the live contests page; this is not evidence that BrowserOS installed the candidate.
- Physical phone testing and all profile charts/contest routes on real devices remain separate checks.
- The original pending listing used the previous Firefox ID. The owner selected a new identity for self-distribution; the manifest is version 1.0.0.

Changes preserve readable runtime files, narrow Codeforces-only host access, and no dependency on a server owned by the extension.

Mozilla approved the new 1.0.0 submission for self-distribution on 29 December 2026 after validation reported 0 errors and 0 warnings. The downloaded signed XPI was verified: all 25 non-manifest runtime files were byte-identical to the submitted ZIP, the manifest was semantically identical, and a permanent installation in an isolated stock Firefox 162.0.2 restored settings and displayed the live contest countdown. SHA-256: 28079aa0eb3a3dc154bef5bad4dde4896fa527be2d2f129233fd6627f370c06e.
