# Roomtrail website hosting

The static website in [`site/`](../site/) is designed for Cloudflare Pages with
direct Git integration. It has no framework, dependency install, or generated
build output.

## Create the Pages project

1. In the Cloudflare dashboard, choose **Workers & Pages → Create → Pages →
   Connect to Git** and authorize the `vijayaramarao/roomtrail-browser`
   repository.
2. Use project name `roomtrail` (or `roomtrail-site` if that name is occupied).
3. Set **Production branch** to `main`.
4. Set **Framework preset** to `None`.
5. Leave **Root directory** and **Build command** blank.
6. Set **Build output directory** to `site`.
7. Do not add environment variables; the site requires none.

Cloudflare will create a `*.pages.dev` deployment and deploy each change to
`main`. Pull requests receive preview deployments through the Git integration.

## Delegate DNS from Unstoppable

Do this only after Cloudflare has accepted `roomtrail.org` as a zone.

1. Add `roomtrail.org` to Cloudflare and note the two Cloudflare nameservers
   assigned to the zone. They are account-specific and must not be guessed or
   copied from another zone.
2. In Unstoppable Domains, open the DNS or nameserver settings for
   `roomtrail.org`, choose custom nameservers, and replace the current
   nameservers with the two assigned by Cloudflare.
3. Wait until Cloudflare reports the zone **Active** before attaching either
   custom domain to Pages. Nameserver propagation can take time.

Do not manually create placeholder A, AAAA, or CNAME records before adding the
Pages custom domains. Cloudflare creates and validates the required records
when the domains are attached.

## Attach the domains and redirect `www`

1. In the Pages project, open **Custom domains** and add `roomtrail.org`.
2. After it is active, add `www.roomtrail.org` to the same Pages project.
3. In **Rules → Redirect Rules**, create a single redirect rule:
   - Match: hostname equals `www.roomtrail.org`
   - Target: `concat("https://roomtrail.org", http.request.uri.path)`
   - Status: `301`
   - Preserve query string: enabled
4. Verify both `https://roomtrail.org/` and a path/query on the `www`
   hostname.

The page declares `https://roomtrail.org/` as its canonical URL. The redirect
rule makes that choice consistent for visitors and search engines. A repository
`_redirects` file is intentionally not used because Cloudflare Pages static
redirects do not reliably provide hostname-only canonicalization.

## Local verification

Run:

```sh
npm run check:site
```

For a visual check, serve the repository root with any static file server and
open `/site/`. The site itself makes no runtime third-party requests.
