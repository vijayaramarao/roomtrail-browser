// SPDX-License-Identifier: GPL-3.0-or-later

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const root = path.resolve(__dirname, "..");
const html = fs.readFileSync(path.join(root, "site", "index.html"), "utf8");
const css = fs.readFileSync(path.join(root, "site", "styles.css"), "utf8");
const headers = fs.readFileSync(path.join(root, "site", "_headers"), "utf8");
const hosting = fs.readFileSync(path.join(root, "docs", "WEBSITE-HOSTING.md"), "utf8");

test("site has essential document and accessibility metadata", () => {
  assert.match(html, /<html lang="en">/);
  assert.match(html, /<meta name="viewport"/);
  assert.match(html, /<meta name="description"/);
  assert.match(html, /<link rel="canonical" href="https:\/\/roomtrail\.org\/">/);
  assert.match(html, /<a class="skip-link" href="#main">/);
  assert.match(html, /<main id="main">/);
  assert.match(html, /<h1[ >]/);
  assert.match(css, /prefers-reduced-motion/);
});

test("all same-page fragment links have targets", () => {
  const fragments = [...html.matchAll(/href="#([^"]+)"/g)].map((match) => match[1]);
  assert.ok(fragments.length > 0);
  for (const fragment of fragments) {
    assert.match(html, new RegExp(`id="${fragment}"`), `missing #${fragment}`);
  }
});

test("site exposes current project, community, and reporting links", () => {
  const requiredLinks = [
    "https://github.com/vijayaramarao/roomtrail-browser",
    "https://github.com/vijayaramarao/roomtrail-browser/issues",
    "https://github.com/vijayaramarao/roomtrail-browser/blob/main/CONTRIBUTING.md",
    "https://github.com/vijayaramarao/roomtrail-browser/security/policy",
    "https://github.com/vijayaramarao/roomtrail-browser/security/advisories/new",
    "https://discord.gg/VBMCheh7n",
  ];
  for (const link of requiredLinks) assert.ok(html.includes(link), `missing ${link}`);
});

test("readiness limits and project attribution are explicit", () => {
  assert.match(html, /not a public beta or stable release/i);
  assert.match(html, /not ready for sensitive use/i);
  assert.match(html, /installer is unsigned/i);
  assert.match(html, /do not provide anonymity/i);
  assert.match(html, /VijayaRamarao and contributors/);
});

test("Cloudflare configuration is static and documented", () => {
  assert.match(headers, /Content-Security-Policy:/);
  assert.match(hosting, /Production branch.*`main`/i);
  assert.match(hosting, /Build output directory.*`site`/i);
  assert.match(hosting, /Unstoppable Domains/);
  assert.match(hosting, /www\.roomtrail\.org/);
  assert.equal(fs.existsSync(path.join(root, "site", "CNAME")), false);
  assert.equal(fs.existsSync(path.join(root, "site", "_redirects")), false);
});
