# Privacy policy

CarbonCode does not collect personal data or send telemetry to its developer. Settings and cached public contest schedules are stored locally through the browser's extension storage. The next-contest mode retrieves the official public Codeforces contest list without authentication credentials or the referring page URL. Turning the countdown off or selecting a custom event stops new contest-list refreshes.

Custom event names and dates are stored in the extension and displayed inside a separate extension-origin frame. They are not placed in the host website's DOM, URL, attributes or messages, and the frame makes no network requests. The site can observe the presence of the frame but cannot directly read its cross-origin document. Avoid storing sensitive information unnecessarily.

Verdict feedback uses a transient per-tab submission timestamp in the extension's session storage, not the website's storage. It is eligible for at most two minutes and is removed when consumed, expired, or the tab closes; cross-navigation timestamps are not stored for private-browsing tabs. No submission contents, account identifiers or credentials are stored by CarbonCode. The extension does not submit solutions or register for contests.

Codeforces handles its own accounts and network requests according to its policies. You can clear CarbonCode preferences by removing the extension or its local data.
