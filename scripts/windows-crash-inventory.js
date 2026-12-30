// SPDX-License-Identifier: GPL-3.0-or-later
const fs = require("node:fs");
const path = require("node:path");

function isInsideProfile(profileRoot, candidate) {
  const relative = path.relative(profileRoot, candidate);
  return relative === "" || (!path.isAbsolute(relative) && relative !== ".." && !relative.startsWith(`..${path.sep}`));
}

function isCrashEvidencePath(relativePath) {
  const normalized = relativePath.split(path.sep).join("/");
  return /(^|\/)(crashpad|crashes|crash reports?|reports?)(\/|$)/i.test(normalized)
    || /(^|\/)[^/]*(crash|\.dmp$|\.mdmp$)/i.test(normalized);
}

// Only explicit diagnostic locations; Chromium storage also uses .log files.
function eligible(relative) {
  const name = relative.split(path.sep).join("/");
  return /^(?:(?:logs|crashpad|crashes|crash reports?|reports?)\/)?(?:debug|chrome_debug|electron|roomtrail|main|crash|crashpad|diagnostic|error)(?:[-_]\d+)?\.(?:log|txt)$/i.test(name)
    || /^(?:logs|crashpad|crashes|crash reports?|reports?)\/[\w -]+\.(?:log|txt)$/i.test(name);
}

function inspect(file, expected, needles, result) {
  const fd = fs.openSync(file, "r");
  try {
    const stable = stat => stat.isFile() && stat.nlink === 1 && stat.dev === expected.dev
      && stat.ino === expected.ino && stat.size === expected.size && stat.mtimeMs === expected.mtimeMs;
    if (!stable(fs.fstatSync(fd))) return false;
    const data = Buffer.alloc(expected.size);
    let offset = 0;
    while (offset < data.length) {
      const count = fs.readSync(fd, data, offset, data.length - offset, offset);
      if (!count) break;
      offset += count;
    }
    if (needles.some(bytes => data.subarray(0, offset).includes(bytes))) result.status = "present";
    return offset === data.length && stable(fs.fstatSync(fd));
  } finally {
    fs.closeSync(fd);
  }
}

// Called after shutdown, only on the temporary profile created by windows-smoke.
function inventoryCrashEvidence(profile, markers) {
  const result = { status: "unavailable", candidateFiles: 0, eligibleFiles: 0, inspected: 0,
    skippedOversize: 0, candidateListTruncated: false, traversalTruncated: false };
  let remaining = 8 * 1024 * 1024;
  let entries = 0;
  let incomplete = false;
  try {
    const needles = markers.flatMap(marker => [
      Buffer.from(marker), Buffer.from(marker, "utf16le"), Buffer.from(marker, "utf16le").swap16()
    ]);
    if (!needles.length || fs.lstatSync(profile).isSymbolicLink()) return result;
    const root = fs.realpathSync.native(profile);
    const pending = [root];
    while (pending.length) {
      const directory = pending.pop();
      if (fs.lstatSync(directory).isSymbolicLink() || fs.realpathSync.native(directory) !== directory) {
        incomplete = true;
        continue;
      }
      const dir = fs.opendirSync(directory);
      try {
        let entry;
        while ((entry = dir.readSync())) {
          if (++entries > 10000) {
            result.traversalTruncated = true;
            pending.length = 0;
            break;
          }
          const file = path.join(directory, entry.name);
          const stat = fs.lstatSync(file);
          if (stat.isSymbolicLink() || !isInsideProfile(root, file) || fs.realpathSync.native(file) !== file) {
            incomplete = true;
            continue;
          }
          if (stat.isDirectory()) {
            pending.push(file);
            continue;
          }
          if (!stat.isFile()) continue;
          const relative = path.relative(root, file);
          const diagnostic = eligible(relative);
          if (diagnostic || isCrashEvidencePath(relative)) result.candidateFiles++;
          if (!diagnostic) continue;
          if (++result.eligibleFiles > 32) {
            result.candidateListTruncated = true;
            continue;
          }
          if (stat.nlink !== 1) continue;
          if (stat.size > Math.min(1024 * 1024, remaining)) {
            result.skippedOversize++;
            continue;
          }
          remaining -= stat.size;
          try {
            if (inspect(file, stat, needles, result)) result.inspected++;
          } catch {
            incomplete = true;
          }
        }
      } finally {
        dir.closeSync();
      }
    }
    if (result.status !== "present") {
      result.status = incomplete || result.traversalTruncated || result.inspected !== result.eligibleFiles
        ? "incomplete" : result.inspected ? "absent" : "no-candidates";
    }
  } catch {
    // Never propagate filesystem errors containing profile details.
    if (result.status !== "present") result.status = "unavailable";
  }
  return result;
}

module.exports = { inventoryCrashEvidence };
