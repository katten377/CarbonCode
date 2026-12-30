# Changelog

## 1.0.8

- Redraw native voting arrows, blog metadata, language badges, catalog and team icons, warning glyphs, Gym ratings, toolbars, native modal controls and global scroll/bell glyphs as crisp vectors. Preserve native state transitions, geometry, event targets, and all author content, country flags, logos and motivational images.
- Fix user-blog heading contrast even if Codeforces inserts or rewrites the listing heading after the initial theme injection.
- Improve narrow catalog nesting and title width, move native Gym filtering and search before the long contest list on mobile, and keep rating pagination and rating delta readable.
- Theme the native Markdown toolbar submenu in dark mode and retain original styling when CarbonCode is off.
- Prevent clipped blog metadata on narrow screens and fix the mobile ratings header search overlap; improve native standings and search result number contrast.

## 1.0.7

- Show auxiliary, API-labelled progress and results for your own stalled public solo practice submissions without replacing native verdicts; respect a shared 2.01-second minimum between API requests and stop polling after completion or timeout.
- Fix the native user-blog heading's dark-mode contrast while preserving authored article styles and original mode.
- Refine top and regular comment cards with subtle borders, padding around votes and avatars, and responsive nesting.
- Correct the private-message history contrast and remove the rules notice's distracting text shadow.

## 1.0.6

- Stack wide author-floated illustrations above prose on mobile instead of squeezing text into a narrow column. Desktop author alignment and inline icons remain unchanged.
- Keep the wider layout the same width as stock when the mobile layout already fills the screen. Bound native message composer popups and let wide forms scroll internally.
- Decode contest schedules at the same timestamp as the cache stamp, preserving rounds that would become upcoming after a wall-clock rollback during fetching.
- Show the original/off mode and allow direct recovery if stored theme/countdown settings are invalid. Keep recoverable preferences. Save preference edits via an authenticated serialized background handler so dismissing the toolbar popup cannot cancel queued writes.
- Harden release verification against a changed Firefox identity, more reserved Windows archive names, and nonregular ZIP entries.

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
