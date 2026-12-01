# Privacy and data-flow notes

These notes describe the current early build and must be updated whenever behavior changes. They are not a guarantee that browsing is anonymous.

## Roomtrail itself

- No analytics, advertising SDK, app telemetry, user account, sync service, or payment system is currently included.
- Opening a new tab does not contact a search provider or website.
- Workspace configuration is stored locally in the Electron user-data directory. Browser cookies and site storage are held in separate local Chromium partitions for each workspace.
- The “Clear space” action clears site storage and cache for the selected workspace; it does not delete the workspace configuration.
- Website permission requests are denied by default.

## Network requests you initiate

- Address-bar searches are sent directly to DuckDuckGo. The search provider receives the query and normal network metadata such as the connecting IP address. Roomtrail does not proxy or store the query.
- Websites you visit receive normal connection metadata and can use their own tracking techniques. The current build has no ad/tracker blocker and does not make browsing anonymous.
- No filter-list download or automatic update service is currently enabled.

## Future changes

Before adding filter-list downloads, updates, diagnostics, or payments, document the contacted services, data sent, retention, and user controls here. Review this notice for accuracy before any public release.
