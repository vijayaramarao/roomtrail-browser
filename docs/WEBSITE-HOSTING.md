# Roomtrail website deployment

The official project website is [roomtrail.org](https://roomtrail.org/). Its
static source lives in [site/](../site/) in this repository.

## Production source of truth

The site is deployed as static assets by the existing Cloudflare Worker
roomtrail-browser, connected to vijayaramarao/roomtrail-browser.

- Production branch: `main`
- Cloudflare Worker project: roomtrail-browser
- Repository path: /
- Build output directory: `site` (static asset directory)
- Production deploy command: npx wrangler deploy
- Runtime bindings, variables, and secrets: none

Cloudflare's PR preview deployment is not the production source of truth;
production changes only when the reviewed site source is merged to `main`.

Changes merged to GitHub main are the production source. Edit the site in this
repository; do not create a second Pages project or manually upload a separate
copy. Cloudflare's Worker build should remain connected to the repository and
production branch.

## Domains and canonical URL

The production Worker has both roomtrail.org and www.roomtrail.org attached as
custom domains. Cloudflare manages the required DNS records; do not add
placeholder A or AAAA records manually.

The domain is registered through Unstoppable Domains, with Cloudflare serving the zone. The apex is canonical. In the roomtrail.org zone, the Single Redirect rule is:

- Match expression: (http.host eq "www.roomtrail.org")
- Target expression: concat("https://roomtrail.org", http.request.uri.path)
- Status: 301
- Preserve query string: enabled

Keep the apex page's canonical and Open Graph URLs pointed at
https://roomtrail.org/. Verify a path and query on www redirect to the same path
and query on the apex.

## Local review

The site is plain HTML and CSS with no runtime third-party requests. Review the
source from the repository root with a local static file server at /site/. For
a focused project check, run npm run check:site.

This checks site structure and policy; it does not establish application
security, accessibility conformance, or release readiness.
