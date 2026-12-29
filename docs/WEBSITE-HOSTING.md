# Roomtrail website deployment

The official project website is [roomtrail.org](https://roomtrail.org/). Its
static source lives in [site/](../site/) in this repository.

## Production source of truth

- Production branch: `main`
- Build output directory: `site` (plain static files, no build step)

Keep hosting separate from browser packaging and pull request checks.
Serve only reviewed files from `site/` over HTTPS. Apply the headers in
`site/_headers` or their equivalent.

## Domains and canonical URL

Redirect www.roomtrail.org to https://roomtrail.org/ with HTTP 301,
preserving the path and query string.

Keep the apex page's canonical and Open Graph URLs pointed at
https://roomtrail.org/. Verify a path and query on www redirect to the same path
and query on the apex.

## Local review

The site is plain HTML and CSS with no runtime third-party requests. Review the
source from the repository root with a local static file server at /site/. For
a focused project check, run npm run check:site.

This checks site structure and policy; it does not establish application
security, accessibility conformance, or release readiness.
