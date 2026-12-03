# Manual Windows real-site filter compatibility report

This optional maintainer/tester workflow checks a few public sites in a packaged Roomtrail build. It is deliberately **not CI**: contacting third-party sites must remain an explicit, manual action, and a person must judge whether the site's important behavior works.

## Safety boundary

- Start from a trusted packaged build and record its exact Git commit.
- Test only public homepages with dummy data. Do not sign in, submit forms, open account/private pages, or paste a URL.
- Supply bare hostnames only. The runner rejects schemes, credentials, ports, paths, query strings, fragments, IP addresses, common local/reserved names, and names that resolve to non-public IP ranges immediately before navigation.
- The runner creates a fresh temporary profile and tries to delete it on normal exit, Ctrl+C, or termination. If deletion fails it prints a generic warning without exposing the local path; remove the Roomtrail real-site test profile from the system temp directory before sharing the machine.
- The generated report contains only the commit, Windows release/architecture, UTC run time, public hostname, allowlisted Chromium load error, and constrained manual outcomes. It excludes full URLs, page titles/content, request destinations, free-form notes, and browsing history.
- Running the check still contacts each selected site and its dependencies directly. It also opens a loopback-only, unauthenticated Chromium debugging endpoint for the duration of the run; other local processes could inspect it. Close unrelated untrusted local programs first. This is not anonymity protection, a tracker census, or proof that every feature works.

## Run

Build or unpack Roomtrail on Windows, then open PowerShell in the source checkout. Use a new output filename because the runner will not overwrite an existing report:

```powershell
npm run report:real-sites -- release\win-unpacked\Roomtrail.exe --revision <40-character-commit> --output real-site-report.md example.com
```

Up to 10 public hostnames may be listed. For each one, inspect the visible public homepage and choose `works`, `breaks`, or `unclear` for one representative key action. If it breaks, the runner temporarily pauses filtering, reloads, asks whether that fixed the breakage, and restores filtering before continuing.

Review the Markdown file before attaching or pasting it into issue #2. Add explanatory context separately only if it contains no private URLs, credentials, query strings, page content, browsing history, or sensitive client information. Report security vulnerabilities through GitHub private vulnerability reporting instead.

## Limits

The report is a small compatibility sample. A successful result does not prove complete site compatibility, tracker blocking, privacy, or security. A failure does not prove filtering caused the problem unless the pause comparison fixes it. The workflow does not identify individual requests or trackers and intentionally records no request URLs or page data. DNS can change between the runner's public-address check and Chromium's request, so the check reduces accidental local-network navigation but cannot prevent DNS rebinding by a malicious public hostname.
