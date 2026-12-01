# Roomtrail

An experimental desktop browser centered on named workspaces. Roomtrail is a working early build, not a finished or security-reviewed browser.

## Try it

Requires Node.js 22 or newer. From the project folder:

```sh
npm install
npm start
```

It has tabs and basic navigation, persistent workspaces with separate Chromium storage partitions, and a per-workspace clear-data action. Website permissions are denied by default. Core workspace, tab, and cookie-separation flows passed an isolated smoke test; that is not a security audit or full compatibility test.

**Use dummy data only.** Workspace partitions are not a hardened security boundary. Do not use Roomtrail for sensitive accounts or information. It has no signed update or security-response process.

## Product direction

The long-term hypothesis is a paid, minimalist browser for people who want a calmer interface, useful privacy protections, and dependable security updates. Workspace organization is one possible point of difference. This build does **not** yet include an ad/tracker blocker, payment system, or automatic update service; no price or release promise has been set. The project is independent and is not affiliated with Brave.

## Windows packaging

`npm run dist:win` builds an x64 NSIS installer into `release/`. The installer is unsigned and has not been verified on a clean Windows installation.

## Contribute

Bug reports, usability feedback, and feature proposals are welcome through GitHub Issues. Include your OS and steps to reproduce; never include credentials or private browsing data.

A project license has not yet been selected, so please hold off on code pull requests until licensing terms are added. See [CONTRIBUTING.md](CONTRIBUTING.md).

## Status and name

Roomtrail is a provisional name and has not been legally cleared. This project is independent and unaffiliated with browser vendors. It is not ready for public distribution. See [RELEASE-CHECKLIST.md](RELEASE-CHECKLIST.md) for remaining work.
