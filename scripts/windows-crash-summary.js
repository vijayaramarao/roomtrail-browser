// SPDX-License-Identifier: GPL-3.0-or-later
const fs = require("node:fs");
const path = require("node:path");

function countEntries(open) {
  let directory;
  try {
    directory = open();
  } catch (error) {
    return { status: error.code === "ENOENT" ? "missing" : "unknown" };
  }
  try {
    try {
      for (let count = 0; count <= 10000; count++) {
        if (directory.readSync() === null) return { status: "observed", count };
      }
      return { status: "truncated", count: 10000 };
    } finally {
      directory.closeSync();
    }
  } catch {
    return { status: "unknown" };
  }
}

function reportingSnapshot() {
  function sample(base, ...parts) {
    if (!base || !path.isAbsolute(base)) return { status: "unknown" };
    return countEntries(() => fs.opendirSync(path.join(base, ...parts)));
  }
  const local = process.env.LOCALAPPDATA;
  const machine = process.env.ProgramData;
  const wer = ["Microsoft", "Windows", "WER"];
  return {
    localCrashDumps: sample(local, "CrashDumps"),
    userQueue: sample(local, ...wer, "ReportQueue"),
    userArchive: sample(local, ...wer, "ReportArchive"),
    machineQueue: sample(machine, ...wer, "ReportQueue"),
    machineArchive: sample(machine, ...wer, "ReportArchive")
  };
}

function publicInventory(inventory) {
  const { candidateFiles, candidateListTruncated, traversalTruncated, inspected, skippedOversize } = inventory;
  const incomplete = candidateListTruncated || traversalTruncated || skippedOversize.length > 0 || !inspected.length;
  return {
    candidateFiles, candidateListTruncated, traversalTruncated,
    inspected: inspected.length,
    skippedOversize: skippedOversize.length,
    markers: inventory.retainedEvidenceContainsMarkers ? "present" : incomplete ? "not-inspected" : "absent"
  };
}

module.exports = { countEntries, reportingSnapshot, publicInventory };
