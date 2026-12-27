<div align="center">

<img src="docs/carboncode-banner.svg" alt="CarbonCode — a better workspace for Codeforces" width="100%">

**A cleaner Codeforces workspace.**

[![Verify](https://github.com/katten377/CarbonCode/actions/workflows/verify.yml/badge.svg)](https://github.com/katten377/CarbonCode/actions/workflows/verify.yml)
![Version](https://img.shields.io/badge/version-1.0.0-f5e44c?style=flat-square&labelColor=202328) ![Manifest V3](https://img.shields.io/badge/Manifest-V3-b6bbc3?style=flat-square&labelColor=202328) ![Runtime dependencies](https://img.shields.io/badge/runtime%20dependencies-0-a2e8b3?style=flat-square&labelColor=202328)

[English](#overview) · [Русский](#на-русском) · [Installation](#installation) · [Architecture](#architecture)

</div>

## Overview

CarbonCode is an independent browser extension for Codeforces. It refreshes the familiar interface with a restrained carbon palette, clearer visual hierarchy, and optional contest-focused features without changing the judge, problem statements, submissions, or account workflow.

### Built for practice

- **Four accents:** Sport yellow, amethyst, steel blue, and copper red.
- **Dark, light, system, or original:** switch without reloading.
- **Countdown:** nearest public contest, a custom event, or off.
- **Refined interface:** consistent icons, readable standings, source code and score panels.
- **Verdict feedback:** optional accepted/wrong-answer animations and testing pulse.
- **Responsive layout:** desktop, tablet and phone.
- **Optional seasonal and motivational artwork.**
- **English and Russian** settings.

<div align="center">
<img src="docs/score-panel.jpg" alt="CarbonCode score panel preview" width="320">
<br><sub>Carbon score panel · interface detail</sub>
</div>

## Installation

> **First public release:** Firefox is awaiting Mozilla review. Release downloads will appear in [Releases](../../releases); until then, both browser ZIPs can be built locally from the source below.

| Browser | Installation |
| --- | --- |
| Firefox 140+ (desktop), 142+ (Android) | Install the signed extension from Mozilla Add-ons once review is complete. |
| Chrome / Edge / Chromium 121+ (desktop) | Download the Chromium ZIP when a release is available, or build it locally, then extract it, open the browser's extensions manager, enable Developer mode, and choose **Load unpacked**. Select the extracted folder containing `manifest.json`. |
| Firefox (development) | Build or extract the Firefox ZIP, open `about:debugging#/runtime/this-firefox`, choose **Load Temporary Add-on**, and select `manifest.json`. Temporary installs are for testing and disappear after a browser restart. |

Disable older experimental builds before switching to the public version so two themes do not modify the same page. Refresh any open Codeforces tabs after installing. Standard mobile Chrome does not support unpacked desktop extensions.

### Settings at a glance

The default is the Carbon dark theme with the yellow accent, original site width, automatic winter decoration, and the next contest countdown. The browser language is selected automatically (English or Russian). Verdict animations and motivating artwork are enabled initially; both can be switched off independently. The custom event timer accepts a title up to 80 characters and a local date/time.

## Architecture

CarbonCode is a Manifest V3 WebExtension with no runtime package dependencies, tracking SDKs, backend, or external code loader. The source is intentionally readable and not bundled or minified.

| Module | Responsibility |
| --- | --- |
| `src/common/prefs.js` | Defaults, validation and language selection |
| `src/common/calendar.js` | Public contest schedule, TTL cache, request backoff and countdown formatting |
| `src/common/icons.js` | SVG icon enhancement and native icon restoration |
| `src/common/flux.css` | Theme tokens and responsive Codeforces styling |
| `src/common/popup.*` | Settings and local persistence |
| `src/browsers/{firefox,chromium}/` | Manifest and browser-specific page, profile-graph and verdict integration |

The build overlays the selected browser directory onto the common source. This removes shared-file duplication while retaining the browser-specific integration tested for release.

### Build locally

Requires **Python 3.9+**. No packages to install.

```bash
python scripts/build.py
```

The two installable archives are written to `dist/`. The payload matches the source files exactly. The build fixes archive order, timestamps and platform metadata; compression versions may still affect ZIP bytes across environments.

Run the included verification suite (Node.js 20+):

```bash
node --test tests/calendar.test.js
python scripts/verify.py
```

## Privacy

CarbonCode stores preferences and cached schedules locally. It retrieves public contest data from the official [Codeforces API](https://codeforces.com/apiHelp/methods#contest.list) only when automatic contest countdown is enabled. It does not send telemetry to the developer. Custom event names and dates are visible on the Codeforces page, so avoid entering sensitive information.

See [Privacy policy](PRIVACY.md) and [third-party notices](NOTICE.md).

## На русском

CarbonCode — независимое расширение для Codeforces, которое делает интерфейс аккуратнее, не меняя привычное расположение элементов.

**Что умеет:** тёмная и светлая темы, четыре акцента, отсчёт до ближайшего контеста или своей даты, обновлённые иконки, анимации вердиктов, адаптивная вёрстка, праздничное оформление и настройки на русском и английском языках.

Откройте настройки расширения, чтобы выбрать оформление и отключить ненужные функции. Для Chromium скачайте ZIP из раздела [Releases](../../releases), распакуйте и загрузите папку через меню расширений. Публикация Firefox находится на проверке Mozilla. До появления файлов в релизе можно самостоятельно собрать ZIP из исходников. Минимальные версии: Firefox 140 для ПК, Firefox 142 для Android, Chromium 121 для ПК. После установки обновите уже открытые вкладки Codeforces.

**Разработка:** `python scripts/build.py` создаёт обе сборки без внешних зависимостей.

## License & attribution

The extension is free to use. The author has not granted a general open-source redistribution license at this time. Codeforces is not affiliated with this project; third-party artwork and trademarks remain subject to their own rights. See [NOTICE.md](NOTICE.md).

<div align="center"><sub>Made for people who love solving problems.</sub></div>
