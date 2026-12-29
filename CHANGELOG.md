# Changelog

## 0.3.0 - 2026-12-30

- Compatibility with DSH 0.4.x: change the injected timer key from `timer` to `std:timer` and declare `engines.dsh: ^0.4.1-alpha.1` (the old `<0.3.0` range also fails semver pre-release matching for 0.4.1-alpha.1).
- Add a multi-provider subscription quota module (`lib/quota.js`) for Codex, OpenDesign, OpenCode Go and Command Code, with host routes `/quota`, `/quota/key` and OpenDesign device-authorization endpoints.
- Default the dock card to the quota tab (was day).
- Credit dsh-multi-provider-usage in the READMEs and THIRD_PARTY_NOTICES for the dual-bar pattern and elapsed-time formula; the mcode-quota reference is not credited as it is the maintainer's own plugin.
- Fold the week view away and add quota as a fourth equal tab beside hour, day and month; the quota tab shows a compact two-column grid with dual progress bars (actual usage bar over a reset-time bar, thicker than dsh-multi-provider-usage's 5px/3px tracks), reset times, refresh and inline credential setup.
- Fix the floating panel disappearing: floating mode is now portalled to `document.body`, clamped to the viewport on drag/resize/load, and the card opens on the side with room and caps its height.

## 0.2.1 - 2026-11-08

- Make the Chinese README the default page (README.md) and move the English one to README.en.md; both link to each other.
- Add a Credits section naming the project this package ports from, next to the existing THIRD_PARTY_NOTICES.md.

## 0.2.0 - 2026-10-25

- Package the plugin as a DSH bundle (`dsh.bundle.patch`) so the plugin panel can install it, show its card and toggle its row.
- Open the dock on the day view by default.
- Rename the package to `dsh-cost-speed`; the old `@deepseek-ai/dsh-cost-monitor` name collided with several community plugins.
- Add same-origin, `Sec-Fetch-Site` and loopback-host checks to every HTTP route; write routes now require `POST` with `application/json`.
- Bound request bodies, return generic error bodies, and create data files with `0600` where supported.
- Replace the personal price table with a DeepSeek official API example and a catch-all rule; existing installations keep their own `pricing.json`.
- Add README (Chinese and English), SECURITY.md, smoke checks and this changelog. No build step, no runtime dependencies.

## 0.1.0

- Internal version: live capture through `llm/stream`, minute buckets, hour/day/week/month views, TPS and context readout, editable price table, optional bill import.