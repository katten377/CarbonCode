# Changelog

## 1.0.5

- Fix the wider site setting: override Codeforces’ native 1200 px maximum only in the wider mode, allowing up to 1600 px without changing text scale.

## 1.0.4

- Restore the original owner-selected motivational pictures and normal/winter header logos from the initial public version, with the original dark-logo rendering. Preserve all fixes and the Firefox extension identity.

## 1.0.3

- Theme the native private-message WYSIWYG editor, toolbar, draft controls and rules notice. Preserve authored content and restore the original editor when the dark theme is disabled.

## 1.0.2

- Do not restore an outdated contest schedule after a wall-clock rollback. Mark the cache stale after 15 minutes and discard it after six hours, including after a sleeping tab resumes.
- Keep valid cached results after broker timeouts and racing responses; filter upcoming rounds at the same clock instant used to stamp the cache.

## 1.0.1

- Solved problem rows use a single green background across alternating table rows; unsolved rows retain normal zebra striping in the dark theme.
- Preserve the last good contest schedule when an API response reports conflicting phases for the same contest ID.

## 1.0.0 — initial public release candidate

- GNU GPLv3 for original project code.
- Five coordinated accents, including cool Mint in both themes and the private event countdown, dark/light/system/original site modes, and Russian/English settings.
- Public contest countdown and private custom-event countdown, optional motivational illustrations and seasonal verdict feedback.
- Responsive Codeforces interface, precise native icon hit targets, readable standings, problem archive, filters, score panels and source views.
- Local-only preferences and public contest schedule cache; no runtime dependencies or telemetry.
- Original geometric toolbar mark and project artwork; the native website logo is styled in place.
- Strict schedule validation, a single anonymous background fetch across tabs, and bounded cache/response handling.
- Correctly restore original mode, avoid duplicated SVG decorations, and match instant verdict feedback to the newest submission.