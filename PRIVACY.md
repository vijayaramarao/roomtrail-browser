# Privacy and data-flow notes

These notes describe the current early build and must be updated whenever behavior changes. They are not a guarantee that browsing is anonymous.

## Roomtrail itself

- No analytics, advertising SDK, app telemetry, user account, sync service, or payment system is currently included. The bundled content-filter engine runs locally.
- Opening a new tab does not contact a search provider or website.
- Workspace configuration is stored locally in the Electron user-data directory. Browser cookies and site storage are held in separate local Chromium partitions for each workspace. Tab restoration is off by default and must be enabled separately in each workspace. When enabled, up to 50 HTTP(S) tab addresses are saved on-device in that configuration and restored when the app starts. Username/password credentials and URL fragments are removed before saving; query strings are retained and may contain sensitive information. No tab addresses are synced or sent by Roomtrail. Turning restoration off deletes that workspace’s saved addresses; “Clear space” also deletes them.
- The “Clear space” action clears site storage, cache, and saved tab addresses for the selected workspace; it does not delete the workspace configuration. Per-site filter exceptions are stored in that local workspace configuration and can be removed by resuming filtering on the site.
- Website permission requests are denied by default.
- A page tab may navigate its top-level document only to HTTP(S), or use Roomtrail’s local `about:blank` new-tab state. Page-initiated `file:`, `mailto:`, `data:`, `javascript:`, and custom-protocol top-level attempts are contained in the existing tab; Roomtrail does not intentionally launch an external application for them. This does not restrict ordinary scripts already running within a visited page or claim that page subresources use only HTTP(S).
- Downloads initiated by a page use a native save dialog with a suggested filename; the user chooses the destination or cancels. Saved files live outside Roomtrail workspaces and are not deleted by “Clear space.”

## Network requests you initiate

- Address-bar searches are sent directly to DuckDuckGo. The search provider receives the query and normal network metadata such as the connecting IP address. Roomtrail does not proxy or store the query. Inputs that look like local paths or unsupported URL schemes are rejected locally instead of being sent as search terms.
- Roomtrail applies bundled EasyList and EasyPrivacy network and cosmetic rules locally. This best-effort filtering can miss trackers or break site features; it does not make browsing anonymous. Websites you visit still receive ordinary connection metadata and may use first-party tracking.
- You can pause/resume filtering for an exact hostname in a workspace. While paused, filtering is skipped for pages on that hostname and all requests they make, including requests to third-party hosts; this can allow ads or trackers. The setting reloads the page, is saved locally, and is not sent anywhere. Subdomains are separate entries.
- Filter rules are a frozen snapshot (EasyList version 202612011816, upstream commit `034fb9cffccab4979c8ff818fc7cdccbe919b159`, upstream last modified 01 Dec 2026 18:16 UTC). Roomtrail does not download filter lists or send browsing data to a filter provider. Rule updates arrive only in a reviewed app/source release; old releases become stale.

## Future changes

If an explicit user-controlled filter-update mechanism is added, document its network destination, request metadata, update cadence, integrity checks, and offline behavior here before enabling it. Review this notice for accuracy before any public release.
