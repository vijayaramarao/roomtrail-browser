# Manual Windows real-site filter compatibility report

This optional maintainer/tester workflow checks a few public sites in a packaged Roomtrail build. It is deliberately **not CI**: contacting third-party sites must remain an explicit, manual action, and a person must judge whether the site's important behavior works.

## Safety boundary

- Start from a trusted packaged build and record its exact Git commit.
- Test only public homepages with dummy data. Do not sign in, submit forms, open account/private pages, or paste a URL.
- Supply bare hostnames only. The runner rejects schemes, credentials, ports, paths, query strings, fragments, IP addresses, common local/reserved names, and names that resolve to non-public IP ranges immediately before navigation.
- The runner creates a fresh temporary profile and tries to delete it on normal exit, Ctrl+C, or termination. If deletion fails it prints a generic warning without exposing the local path; remove the Roomtrail real-site test profile from the system temp directory before sharing the machine.
- The generated report contains only the commit, Windows release/architecture, UTC run time, observation mode, public hostname, allowlisted Chromium load error, and constrained outcomes. It excludes full URLs, page titles/content, request destinations, free-form notes, and browsing history.
- Running the check still contacts each selected site and its dependencies directly. It also opens a loopback-only, unauthenticated Chromium debugging endpoint for the duration of the run; other local processes could inspect it. Close unrelated untrusted local programs first. This is not anonymity protection, a tracker census, or proof that every feature works.

## Run

Build or unpack Roomtrail on Windows, then open PowerShell in the source checkout. Use a new output filename because the runner will not overwrite an existing report:

```powershell
npm run report:real-sites -- release\win-unpacked\Roomtrail.exe --revision <40-character-commit> --output real-site-report.md example.com
```

Up to 10 public hostnames may be listed. For each one, inspect the visible public homepage and choose `works`, `breaks`, or `unclear` for one representative key action. If it breaks, the runner temporarily pauses filtering, reloads, asks whether that fixed the breakage, and restores filtering before continuing.

Review the Markdown file before attaching or pasting it into issue #2. Add explanatory context separately only if it contains no private URLs, credentials, query strings, page content, browsing history, or sensitive client information. Report security vulnerabilities through GitHub private vulnerability reporting instead.

## Hosted one-host load evidence

A maintainer may manually dispatch the **Windows real-site evidence** workflow from `main` for one reviewed commit and one bare public hostname. The required confirmation records explicit intent to contact that site and to respect its terms and rate limits. The workflow rejects another branch, a mismatched or abbreviated commit, URLs and IP literals, local/reserved names, and hostnames that resolve to private or reserved addresses. It builds and runs the packaged app with a fresh temporary profile, performs one filters-on homepage load, and does not pause filters or submit forms.

The hosted runner has no human observer, so its report always records `unclear` and `not-tested`; it is load/failure-state evidence, not a compatibility pass. In hosted load-only mode, Chromium's HTTP(S) traffic goes through a loopback-only proxy that resolves every destination, rejects the connection if any answer is private or reserved, and connects to a selected validated public address directly. HTTPS remains end-to-end to the original hostname, preserving TLS hostname validation and normal CDN certificates; QUIC and Chromium's implicit loopback bypass are disabled so they cannot bypass the check. DNS answers can still change between separate connections, but each connection is independently resolved, validated, and pinned before its socket opens.

The only uploaded artifact is the sanitized Markdown report above, retained for three days with read-only workflow permissions. The proxy does not log or report destination hosts. No screenshot, page content, full URL, query, credentials, dependency request hosts, browsing history, proxy log, or temporary profile is uploaded. Review the artifact before sharing it in issue #2. Do not dispatch repeatedly to probe a site, bypass site controls, or exceed its terms or rate limits. This workflow never runs for a pull request, push, or schedule.

## Limits

The report is a small compatibility sample. A successful result does not prove complete site compatibility, tracker blocking, privacy, or security. A failure does not prove filtering caused the problem unless the pause comparison fixes it. The workflow does not identify individual requests or trackers and intentionally records no request URLs or page data. The hosted proxy materially reduces DNS-rebinding/private-address risk, but it is not a general browser sandbox or a claim that a malicious public site is safe. It does not constrain non-HTTP(S) operating-system traffic, and pinning one validated address per connection can expose CDN failover differences from an ordinary user session.
