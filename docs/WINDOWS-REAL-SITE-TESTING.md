# Manual Windows real-site filter compatibility report

This maintainer/tester workflow records a bounded compatibility matrix for one exact packaged Roomtrail Windows candidate. It is deliberately **not CI**: contacting third-party sites must remain an explicit, manual action, and a person must judge whether one representative public interaction works. The existing sanitized reporter and Windows packaging workflow are the evidence path; do not replace them with browser telemetry, a crawler, a public-site CI bot, or remote collection.

## Safety boundary

- Start from the packaged Windows workflow artifact for one reviewed full 40-character Git commit. Keep the workflow-run URL and artifact name/ID as build provenance, and confirm the package identifies the same revision before testing. Do not rebuild or substitute an executable locally.
- Use Windows x64 on an edition and release that is still receiving Microsoft security updates. The report must retain the reporter's Windows release/architecture and canonical UTC time; this identifies the sampled environment and does not create a Roomtrail support promise.
- Test only unauthenticated public pages with dummy data. Do not sign in, create an account, submit a form containing personal data, buy or reserve anything, or test banking, health, employer, client, or other sensitive sites.
- Supply bare hostnames only. The runner rejects schemes, credentials, ports, paths, query strings, fragments, IP addresses, common local/reserved names, and names that resolve to non-public IP ranges immediately before navigation.
- Every invocation creates a fresh temporary profile and tries to delete it on normal exit, Ctrl+C, or termination. Never reuse a normal browsing profile. The runner retries transient deletion errors up to six times with increasing delays. Completed reports record the cleanup result. If deletion still fails the runner exits nonzero and prints a generic warning without exposing the local path; remove the Roomtrail real-site test profile from the system temp directory before sharing the machine.
- The generated report contains only the commit, Windows release/architecture, UTC run time, observation mode, public hostname, allowlisted Chromium load error, and constrained outcomes. It excludes full URLs, page titles/content, request destinations, free-form notes, and browsing history.
- Do not publish screenshots, recordings, page content, full URLs, logs, profiles, network captures, interaction details, or copied error text. DNS, TLS, navigation, load, and redirect-boundary failures may appear publicly only through the report's existing sanitized `Load error` field (`ERR_*` or `none`). If the runner aborts before it can create a row, treat the sample as incomplete and do not paste console output.
- Running the check still contacts each selected site and its dependencies directly. It also opens a loopback-only, unauthenticated Chromium debugging endpoint for the duration of the run; other local processes could inspect it. Close unrelated untrusted local programs first. This is not anonymity protection, a tracker census, or proof that every feature works.

## Required current-candidate matrix

Coordinate selections in issue #2 before testing so contributors do not duplicate the same sample. Do not add a permanent endorsed target list to the repository. The minimum complete matrix is **eight hostnames across four categories**, with two independently selected hostnames in each category:

1. **Editorial/news information:** follow one visible link to an unauthenticated public article or topic.
2. **Reference/documentation:** open one public reference, documentation, or explanatory topic through the site's visible navigation.
3. **Public institution/nonprofit information:** open one public program, publication, or informational detail page; do not enter a citizen-service or account flow.
4. **Catalog/listing/discovery:** use one public browse, category, pagination, or item-detail control without adding to a cart, booking, purchasing, or submitting personal data.

Within a category, use different registrable domains and, where ownership is reasonably apparent from the public site, different operators. A hostname cannot count in more than one category. Select pages where the stated interaction is available without accepting optional tracking or entering data. For every hostname, basic load alone is insufficient: a human must perform the category's safe representative interaction with filtering enabled and record `works`, `breaks`, or `unclear` using the existing reporter prompt. Do not put the interaction destination or page content in the report.

Eight is the smallest practical sample that pairs each of four materially different ordinary public browsing patterns. The pair reduces dependence on one site's implementation or outage, while eight rows fit in one invocation of the existing ten-host reporter and remain realistic for careful manual observation. This threshold supports only the claim that those eight interactions on that exact candidate and Windows environment were observed to work. It does not establish universal site compatibility, authenticated flows, forms, purchases, media behavior, privacy, security, accessibility, or compatibility on another revision or platform.

## Evidence sufficiency and review

The public-beta real-site gate can close only when all of the following are true:

- one current exact candidate has a successful Windows packaging workflow run, retained run/artifact provenance, and an exact revision matching all report rows;
- one fresh-profile, manual report contains all eight distinct hostnames, two satisfying each category, with a canonical UTC time and Windows x64 release/architecture still receiving Microsoft security updates;
- every hostname has a human-observed representative interaction beyond load, every filters-on result is `works`, and every `Pausing filters fixed breakage` value is `not-tested`;
- a maintainer reviews category independence, build/revision binding, report completeness, sanitization, and the absence of prohibited or unresolved observations, then links the exact issue #2 comment containing the sanitized report and the exact packaging workflow run from the checklist gate; and
- the checklist's explicit reviewed-evidence record identifies the full revision and states that the accepted report has eight hostnames across four categories. A protocol, hosted load-only report, unreviewed report, or basic-load-only sample is not completion evidence.

When those conditions have been reviewed, checking the gate also requires appending
this exact closed marker to the end of its checklist line, replacing the angle-bracketed
values with the reviewed evidence identifiers:

```text
<!-- real-site-evidence revision=<40-character-Git-commit> issue-comment=https://github.com/vijayaramarao/roomtrail-browser/issues/2#issuecomment-<positive-comment-ID> packaging-run=https://github.com/vijayaramarao/roomtrail-browser/actions/runs/<positive-run-ID> categories=4 hostnames=8 interactions=8 works=8 breaks=0 unclear=0 maintainer-review=complete -->
```

The validator checks the exact repository URLs, positive identifiers, non-placeholder
full revision, complete matrix counts, all-works outcomes, and completed review marker.
It cannot establish that the linked GitHub content exists, belongs to the revision, or
contains honest observations; the maintainer must verify those facts before adding the
marker.

The five basic-load samples already in issue #2 predate this current-candidate matrix. They are useful history but cannot be combined with, carried forward to, or counted as current-candidate completion evidence.

`breaks` and `unclear` are valid honest observations but are not sufficient to close the gate. When either occurs, keep the gate open, open or update a sanitized issue without page details, and triage privately if the investigation would expose URLs, content, requests, logs, or a vulnerability. Pause filtering **only** after `breaks`; answer whether it fixes the break, and let the runner restore filtering before continuing. A pause result can suggest filter-related breakage but does not prove root cause. After remediation, create and package a new exact revision, verify its provenance, and repeat the entire eight-host matrix in a new temporary profile; do not mix rows from revisions. Site changes, transient failures, runner aborts, prohibited-data exposure, failed profile cleanup, or an unconfirmed filtering restore also make the matrix incomplete and require a fresh run.

## Run

Download and unpack the exact Windows workflow artifact on Windows, then open PowerShell in the matching source checkout. Use a new output filename because the runner will not overwrite an existing report:

```powershell
npm run report:real-sites -- release\win-unpacked\Roomtrail.exe --revision <40-character-commit> --output real-site-report.md example.com
```

Up to 10 public hostnames may be listed. For gate evidence, pass the eight pre-coordinated hostnames in one invocation. For each one, inspect the visible public homepage, perform the category's safe representative interaction on that same hostname, wait for loading to finish, and choose `works`, `breaks`, or `unclear`. If and only if it breaks, the runner temporarily pauses filtering, reloads, asks whether that fixed the breakage, and restores filtering before continuing.

If no report appears, note only the fixed stage label locally: check arguments and unused output name (`args`), app launch or controls (`startup`, `debug`), public resolution or load (`dns`, `navigation`), same-host interaction or filtering state (`interaction`, `filter`), profile removal (`cleanup`), or output permissions (`report`). The stage is not a diagnosis. Do not share console output.

Review the Markdown file before attaching or pasting it into issue #2. The coordination comment may map bare hostnames to the four categories, and the final review record may link build provenance, but do not add outcome fields or interaction details beyond the reporter's existing sanitized columns. Report security vulnerabilities through GitHub private vulnerability reporting instead.

## Optional guided GitHub reading check (not matrix evidence)

On Windows with Node 22 and a packaged build from the checked-out commit,
run only if you agree to contact GitHub and its dependencies:

```powershell
npm run report:real-sites -- release/win-unpacked/Roomtrail.exe --revision (git rev-parse HEAD) --output github-reading.md --github-reading
```

Supply no hostname or load-only flag. In the fresh profile, use only the public
Roomtrail repository file list: open README.md, go Back, open LICENSE, go Back.
Answer each prompt after loading settles. Stop with `unclear` for challenges,
login prompts or unexpected destinations. Never sign in or submit data.
The runner checks the same tab and exact addresses at each confirmation,
uses the public-network proxy, never pauses filters and reports one aggregate
outcome. Review the report and cleanup status before sharing.

## Hosted one-host load evidence

A maintainer may manually dispatch the **Windows real-site evidence** workflow from `main` for one reviewed commit and one bare public hostname. The required confirmation records explicit intent to contact that site and to respect its terms and rate limits. The workflow rejects another branch, a mismatched or abbreviated commit, URLs and IP literals, local/reserved names, and hostnames that resolve to private or reserved addresses. It builds and runs the packaged app with a fresh temporary profile, performs one filters-on homepage load, and does not pause filters or submit forms.

The hosted runner has no human observer, so its report always records `unclear` and `not-tested`; it is load/failure-state evidence, not a compatibility pass. In hosted load-only mode, Chromium's HTTP(S) traffic goes through a loopback-only proxy that resolves every destination, rejects the connection if any answer is private or reserved, and connects to a selected validated public address directly. HTTPS remains end-to-end to the original hostname, preserving TLS hostname validation and normal CDN certificates; QUIC and Chromium's implicit loopback bypass are disabled so they cannot bypass the check. DNS answers can still change between separate connections, but each connection is independently resolved, validated, and pinned before its socket opens.

The only uploaded artifact is the sanitized Markdown report above, retained for three days with read-only workflow permissions. The proxy does not log or report destination hosts. No screenshot, page content, full URL, query, credentials, dependency request hosts, browsing history, proxy log, or temporary profile is uploaded. Review the artifact before sharing it in issue #2. Do not dispatch repeatedly to probe a site, bypass site controls, or exceed its terms or rate limits. This workflow never runs for a pull request, push, or schedule.

## Limits

The report is a small compatibility sample. A successful result does not prove complete site compatibility, tracker blocking, privacy, or security. A failure does not prove filtering caused the problem unless the pause comparison fixes it. The workflow does not identify individual requests or trackers and intentionally records no request URLs or page data. The hosted proxy materially reduces DNS-rebinding/private-address risk, but it is not a general browser sandbox or a claim that a malicious public site is safe. It does not constrain non-HTTP(S) operating-system traffic, and pinning one validated address per connection can expose CDN failover differences from an ordinary user session.

## Optional guided address-bar search (local Windows only)

From the reviewed checkout matching the packaged candidate, run:

```powershell
npm run report:real-sites -- release/win-unpacked/Roomtrail.exe --revision (git rev-parse HEAD) --output search.md --duckduckgo-search
```

This contacts DuckDuckGo and its dependencies through the public-destination proxy. The runner opens its homepage and submits **how do rainbows form** through Roomtrail’s address form. There is no query or host argument. Do not combine with another mode, type your own search, open results, or pause filtering.

Wait for each load. Check that relevant results are readable and scrollable, use Roomtrail **Back** to return to the homepage, then **Forward** to restore usable results. Answer each prompt with `works`, `breaks`, or `unclear` (including challenges or uncertain results). Success requires all three confirmations and matching settled destinations in the original protected tab. This is a single manual sample, not a matrix row or a keyboard-input test. Only share the sanitized report, never the query URL or results.
