<div align="center">

<img src="docs/carboncode-banner.svg" alt="CarbonCode — a better workspace for Codeforces" width="100%">

**Competitive programming. Less visual noise.**

[![Version](https://img.shields.io/badge/version-1.0.0-e6d460?style=flat-square&labelColor=202329)](../../releases)
![Manifest V3](https://img.shields.io/badge/Manifest-V3-9ca3af?style=flat-square&labelColor=202329)
![Runtime dependencies](https://img.shields.io/badge/runtime%20dependencies-0-99d8ac?style=flat-square&labelColor=202329)

[English](#overview) · [Русский](#на-русском) · [Installation](#installation) · [Architecture](#architecture)

</div>

## Overview

CarbonCode is an independent browser extension for Codeforces. It refreshes the familiar interface with a restrained carbon palette, clearer visual hierarchy, and optional contest-focused features without changing the judge, problem statements, submissions, or account workflow.

<table>
<tr><td width="55%" valign="top">

### Built for practice

- **Four accents:** Sport yellow, amethyst, steel blue, and copper red.
- **Dark, light, system, or original:** switch without reloading.
- **Countdown:** nearest public contest, a custom event, or off.
- **Refined interface:** consistent icons, readable standings, source code and score panels.
- **Verdict feedback:** optional accepted/wrong-answer animations and testing pulse.
- **Responsive layout:** desktop, tablet and phone.
- **Optional seasonal and motivational artwork.**
- **English and Russian** settings.

</td><td align="center" width="45%">
<img src="docs/score-panel.jpg" alt="CarbonCode score panel preview" width="320">
<br><sub>Carbon score panel · interface detail</sub>
</td></tr>
</table>

## Installation

| Browser | Installation |
| --- | --- |
| Firefox | The first public Firefox release is undergoing Mozilla review. Download the signed version from Mozilla Add-ons once available. |
| Chrome / Edge / Chromium | Download the Chromium ZIP from [Releases](../../releases), extract it, open the browser's extensions manager, enable Developer mode, and choose **Load unpacked**. Select the extracted folder containing `manifest.json`. |
| Firefox (development) | Build or extract the Firefox ZIP, open `about:debugging#/runtime/this-firefox`, choose **Load Temporary Add-on**, and select `manifest.json`. Temporary installs are for testing and disappear after a browser restart. |

Disable older experimental builds before switching to the public version so two themes do not modify the same page.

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

The two installable archives are written to `dist/`. The payload matches the source files exactly; the build uses a stable archive timestamp for repeatable output.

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

Откройте настройки расширения, чтобы выбрать оформление и отключить ненужные функции. Для Chromium скачайте ZIP из раздела [Releases](../../releases), распакуйте и загрузите папку через меню расширений. Публикация Firefox находится на проверке Mozilla.

**Разработка:** `python scripts/build.py` создаёт обе сборки без внешних зависимостей.

## License & attribution

The extension is free to use. The author has not granted a general open-source redistribution license at this time. Codeforces is not affiliated with this project; third-party artwork and trademarks remain subject to their own rights. See [NOTICE.md](NOTICE.md).

<div align="center"><sub>Made for people who love solving problems.</sub></div>
