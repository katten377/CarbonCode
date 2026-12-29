# Privacy policy

CarbonCode does not collect personal data or send telemetry to its developer. Settings and cached public contest schedules are stored locally through the browser's extension storage. The next-contest mode uses a single extension background loader to retrieve the official public Codeforces contest list, without cookies, authentication credentials or the referring page URL. The only explicit host permission is https://codeforces.com/*. Private tabs may read a fresh public cache, but do not initiate refreshes or store browsing activity. Turning the countdown off or selecting a custom event stops new contest-list refreshes.

Custom event names and dates are stored in the extension and displayed inside a separate extension-origin frame. They are not placed in the host website's DOM, URL, attributes or messages, and the frame makes no network requests. The site can observe the presence of the frame but cannot directly read its cross-origin document. Avoid storing sensitive information unnecessarily.

Verdict feedback uses a transient per-tab submission timestamp in the extension's session storage, not the website's storage. It is eligible for at most two minutes and removed on consumption or tab close. Expired records are cleared on the next background operation; cross-navigation timestamps are not stored for private-browsing tabs. No submission contents, account identifiers or credentials are stored by CarbonCode. The extension does not submit solutions or register for contests.

Codeforces handles its own accounts and network requests according to its policies. You can clear CarbonCode preferences by removing the extension or its local data.
