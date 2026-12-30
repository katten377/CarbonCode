<div align="center">

<img src="docs/carboncode-banner.svg" alt="CarbonCode: a refined workspace for Codeforces" width="100%">

[![Verification](https://github.com/katten377/CarbonCode/actions/workflows/verify.yml/badge.svg)](https://github.com/katten377/CarbonCode/actions/workflows/verify.yml)
![Version 1.0.7](https://img.shields.io/badge/version-1.0.7-f5e44c?style=flat-square&labelColor=202328)
![Manifest V3](https://img.shields.io/badge/Manifest-V3-b6bbc3?style=flat-square&labelColor=202328)
![Runtime dependencies: 0](https://img.shields.io/badge/runtime%20dependencies-0-a2e8b3?style=flat-square&labelColor=202328)

[Builds](https://github.com/katten377/CarbonCode/releases) · [Installation](#installation) · [Русский](README.ru.md)

</div>

## A familiar Codeforces, refined

CarbonCode restyles Codeforces without changing how you use the site. Choose a dark, light, system or original theme and one of five accents: Sport yellow, Amethyst, Steel blue, Mint and Copper red.

The countdown can show the next contest or your own event. Tables and filters adapt to smaller windows, while problem pages, rating graphs and verdicts retain their native functions. You can widen the layout or turn off seasonal decoration, illustrations and verdict animations. Settings are available in English and Russian.

<div align="center">
<img src="docs/score-panel.svg" alt="Illustrative CarbonCode score panel with the dark theme" width="440">
<br><sub>Illustrative interface detail</sub>
</div>

CarbonCode is a presentation layer. It does not change judging results, submit solutions, register for contests, or automate your account.

## Installation

Download the browser packages from [GitHub Releases](https://github.com/katten377/CarbonCode/releases), or build them from source using the instructions below.

| Browser | Minimum version | Package |
| --- | --- | --- |
| Firefox desktop | 140 | Signed XPI, if provided; ZIP for temporary testing |
| Chrome, Edge and compatible desktop Chromium browsers | 121 | Chromium ZIP (unpacked extension) |

The Firefox manifest also declares support for Android 142+. Installation depends on Mozilla's distribution availability. Mobile layout has been tested separately; this is not a guarantee of installation on every Android device. Standard mobile Chrome does not load desktop unpacked extensions.

### Firefox

For a permanent installation, use a signed Firefox add-on. If an XPI is included in Releases:

1. Download the signed `.xpi`.
2. Open `about:addons`.
3. Open the gear menu, select **Install Add-on From File**, and choose the XPI.

The unsigned Firefox ZIP is for development and signing, not permanent installation in standard Firefox. To test it temporarily, extract it, open `about:debugging#/runtime/this-firefox`, choose **Load Temporary Add-on**, and select `manifest.json`. Firefox removes the temporary add-on when you restart the browser.

### Chrome / Edge / Chromium

1. Extract `CarbonCode-v1.0.7-Chromium.zip` from the build output or Releases.
2. Open `chrome://extensions` in Chrome, or `edge://extensions` in Edge.
3. Enable **Developer mode**, choose **Load unpacked**, and select the extracted folder containing `manifest.json`.

Keep the extracted folder; the browser reads the extension from there.

**After installation:** disable older experimental copies and refresh open Codeforces tabs. Click the CarbonCode icon in your browser's toolbar to change its settings.

## Settings

CarbonCode starts with the dark Carbon theme and Sport yellow accent, the original Codeforces width, automatic winter decoration and the nearest public contest countdown. Optional verdict animations and motivational artwork are enabled by default and can be disabled independently.

The custom countdown accepts a title of up to 80 characters and a local date/time. The settings language can follow your browser or be set explicitly to English or Russian.

## Privacy

CarbonCode has no telemetry, tracking SDKs, backend or external runtime dependencies. Preferences and the contest schedule cache are stored locally. In next-contest mode, it retrieves the official public [Codeforces contest list](https://codeforces.com/apiHelp/methods#contest.list) without cookies or a page referrer. A single background loader shares public schedule results across tabs. Private tabs can read a fresh cache, but never start a refresh. Recent verdict feedback uses a short-lived private extension session marker, not submission contents.

When the native verdict stalls on your own visible submission list, CarbonCode can show an explicitly API-labelled auxiliary progress/result for public solo practice submissions. It does not replace the site's final verdict, push updates, links or diagnostics; pretests are labelled separately. The official `user.status` and `contest.list` requests share a background limit of at least 2.01 seconds between starts. No polling from private browsing, hidden tabs, or group/gym pages; scored/virtual results are not displayed and polling is stopped when detected. Polling also stops on the final API result or after two minutes.

Custom countdown titles and dates are shown inside an extension-origin frame, not in site-readable page markup. Avoid storing sensitive information unnecessarily.

Read the full [Privacy policy](PRIVACY.md) and [Third-party notices](NOTICE.md).

## Development

The Manifest V3 extension is written in plain JavaScript and CSS, without a bundler or minification.

| Module | Responsibility |
| --- | --- |
| [`prefs.js`](src/common/prefs.js), [popup](src/common/popup.html) | Settings, validation and language |
| [`calendar.js`](src/common/calendar.js) | Public contest schedule, shared cache, background loader and countdown |
| [`icons.js`](src/common/icons.js), [`carboncode.css`](src/common/carboncode.css) | Icons, theme palette and responsive layout |
| [`content.js`](src/common/content.js), [`verdict.js`](src/common/verdict.js) | Page lifecycle and verdict feedback |
| [`browsers/`](src/browsers/) | Browser manifests and profile graph integration |

### Build and verify

Requirements: Python 3.9+ (standard library only), Node.js 20+ for tests.

```bash
python scripts/build.py --source
node --test
python -m unittest discover -s tests -p test_build.py
python scripts/verify.py --dist dist
python tests/problem_rows.py
```

The build produces Firefox and Chromium ZIPs in `dist/`. The verifier checks the packaged source, manifests, paths and archive contents. No dependency installation is required. The final row-color test uses an installed Chrome, Chromium or Edge browser.

To report a problem, open a [GitHub issue](https://github.com/katten377/CarbonCode/issues) and include your browser version, CarbonCode version, affected page and steps to reproduce it. Please remove private account details from screenshots.

## License & attribution

CarbonCode is free to use. Original source code is licensed under GNU GPLv3 (GPL-3.0-only): redistribution and modification are permitted under its terms. This project is neither affiliated with nor endorsed by Codeforces. The original code is provided under [LICENSE](LICENSE). The toolbar uses the project's original geometric mark; see [NOTICE.md](NOTICE.md).

<div align="center"><sub>Made for people who love solving problems.</sub></div>

