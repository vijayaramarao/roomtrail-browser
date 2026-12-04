// SPDX-License-Identifier: GPL-3.0-or-later
const fs = require("node:fs/promises");
const path = require("node:path");

const root = path.resolve(__dirname, "..");
const sources = [
  ["easylist.txt", "https://easylist.to/easylist/easylist.txt"],
  ["easyprivacy.txt", "https://easylist.to/easylist/easyprivacy.txt"]
];

async function fetchList(name, url) {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${name}: upstream returned HTTP ${response.status}`);
  const text = await response.text();
  const version = text.match(/^! Version: (.+)$/m)?.[1];
  const commit = text.match(/^! Commit: (.+)$/m)?.[1];
  const modified = text.match(/^! Last modified: (.+)$/m)?.[1];
  if (!version || !commit || !modified) throw new Error(`${name}: required upstream metadata is missing`);
  return { name, text, version, commit, modified };
}

function replaceNotice(document, pattern, replacement) {
  if (!pattern.test(document)) throw new Error("Filter attribution text not found; no files changed.");
  return document.replace(pattern, () => replacement);
}

async function main() {
  const lists = await Promise.all(sources.map(([name, url]) => fetchList(name, url)));
  if (new Set(lists.map(list => list.version)).size !== 1 || new Set(lists.map(list => list.commit)).size !== 1) {
    throw new Error("EasyList and EasyPrivacy are not from the same upstream snapshot; no files changed.");
  }

  const { version, commit, modified } = lists[0];
  const privacyPath = path.join(root, "PRIVACY.md");
  const privacy = await fs.readFile(privacyPath, "utf8");
  const updatedPrivacy = replaceNotice(privacy,
    /Filter rules are a frozen snapshot \(EasyList version [^,]+, upstream commit `[^`]+`, upstream last modified [^)]+\)\./,
    `Filter rules are a frozen snapshot (EasyList version ${version}, upstream commit \`${commit}\`, upstream last modified ${modified}).`
  );

  const noticesPath = path.join(root, "THIRD_PARTY_NOTICES.md");
  const notices = await fs.readFile(noticesPath, "utf8");
  const updatedNotices = replaceNotice(notices,
    /Both preserve upstream headers and identify snapshot commit [^\n]+\.$/m,
    `Both preserve upstream headers and identify snapshot commit [\`${commit}\`](https://github.com/easylist/easylist/tree/${commit}), list version \`${version}\`, last modified ${modified}.`
  );
  const filtersDir = path.join(root, "src", "filters");
  for (const list of lists) {
    const target = path.join(filtersDir, list.name);
    const temporary = `${target}.tmp`;
    await fs.writeFile(temporary, list.text);
    await fs.rename(temporary, target);
  }

  await fs.writeFile(privacyPath, updatedPrivacy);
  await fs.writeFile(noticesPath, updatedNotices);
  process.stdout.write(`Updated both bundled lists to ${version} (${commit}; ${modified}). Review the diff and site compatibility before release.\n`);
}

main().catch(error => {
  process.stderr.write(`${error.message}\n`);
  process.exitCode = 1;
});
