# Verification — CarbonCode 1.0.0 candidate

29 December 2026. This is a local audit candidate, not an approved or published add-on.

- Node.js: 87 of 87 tests passed; Python: 4 of 4.
- Runtime ZIPs for Firefox and Chromium and the reviewer source archive were built and verified. Rebuilding the runtime ZIPs from that source produces identical archives.
- Firefox 162.0.2: temporarily installed the exact unsigned Firefox ZIP in an isolated profile, verified persisted light theme and Mint, and confirmed the styled countdown on the live Codeforces contests page.
- Edge 159: loaded an unpacked Chromium ZIP in an isolated profile, verified settings, injected page styling, isolated custom-event frame and restoring original mode on a controlled fixture. The separate live site attempt did not confirm injection.
- BrowserOS: the existing installed version was observed on the live contests page; this is not evidence that BrowserOS installed the candidate.
- Physical phone testing, signed permanent Firefox installation, all profile charts/contest routes on real devices, and Mozilla approval remain separate steps.
- The previous Mozilla listing has a pending 1.0.0 submission with the existing Firefox ID. Do not delete it or publish this candidate until the distribution identity and final archive are confirmed.

Changes preserve readable runtime files, narrow Codeforces-only host access, and no dependency on a server owned by the extension.
