#!/usr/bin/env python3
"""Validate Roomtrail's canonical release gates and displayed readiness status."""

from collections import Counter
from pathlib import Path
import re
import sys

ROOT = Path(__file__).resolve().parents[1]
CATEGORIES = {
    "public-beta": ("## Before a public beta", "## Before broad release"),
    "broad-release": ("## Before broad release", "GPL licensing"),
}
ITEM = re.compile(
    r"^- \[(?P<state>[ x])\] <!-- readiness-gate:(?P<category>[a-z-]+)/"
    r"(?P<id>[a-z0-9]+(?:-[a-z0-9]+)*) --> (?P<label>\S.*)$"
)
ANY_CHECKBOX = re.compile(r"^- \[[ x]\] ")
STATUS = re.compile(
    r"<!-- readiness-status:start -->\n.*?\n<!-- readiness-status:end -->", re.DOTALL
)
REAL_SITE_GATE = re.compile(
    r"^- \[(?P<state>[ x])\] <!-- readiness-gate:public-beta/real-site-compatibility --> "
    r"(?P<label>.+)$",
    re.MULTILINE,
)
REAL_SITE_EVIDENCE = re.compile(
    r"<!-- real-site-evidence "
    r"revision=(?P<revision>[0-9a-fA-F]{40}) "
    r"issue-comment=https://github\.com/vijayaramarao/roomtrail-browser/"
    r"issues/2#issuecomment-(?P<issue_comment_id>[1-9][0-9]*) "
    r"packaging-run=https://github\.com/vijayaramarao/roomtrail-browser/"
    r"actions/runs/(?P<run_id>[1-9][0-9]*) "
    r"categories=4 hostnames=8 interactions=8 works=8 breaks=0 unclear=0 "
    r"maintainer-review=complete -->"
)
PRIOR_RELEASE_MIGRATION_GATE = re.compile(
    r"^- \[(?P<state>[ x])\] <!-- readiness-gate:public-beta/prior-release-migration --> "
    r"(?P<label>.+)$",
    re.MULTILINE,
)
PRIOR_RELEASE_MIGRATION_DESCRIPTION = (
    "Verify migration from an actual prior release with existing user data and Chromium profile "
    "data. A privacy-bounded [manual Windows protocol](docs/WINDOWS-PRIOR-RELEASE-MIGRATION.md), "
    "closed JSON Schema, and local validator/report generator define eleven fixed migration, "
    "uninstall, boundary, provenance, and snapshot-rollback outcomes. Closure requires an unchanged "
    "genuine published prior release, an exact reviewed newer packaged Windows x64 candidate, eleven "
    "passes including snapshot restoration, remediation and a complete rerun on a new exact candidate "
    "after any failure, sanitized reviewed evidence, and the terminal machine-checked evidence marker; "
    "one passing sample is not a universal migration or data-loss guarantee."
)
PRIOR_RELEASE_MIGRATION_EVIDENCE = re.compile(
    r"<!-- prior-release-migration-evidence "
    r"prior-version=(?P<prior_version>\d{1,5}\.\d{1,5}\.\d{1,5}) "
    r"prior-revision=(?P<prior_revision>[0-9a-fA-F]{40}) "
    r"prior-release=https://github\.com/vijayaramarao/roomtrail-browser/releases/tag/v(?P=prior_version) "
    r"prior-release-id=[1-9][0-9]* prior-asset-id=[1-9][0-9]* "
    r"candidate-version=(?P<candidate_version>\d{1,5}\.\d{1,5}\.\d{1,5}) "
    r"candidate-revision=(?P<candidate_revision>[0-9a-fA-F]{40}) "
    r"packaging-run=https://github\.com/vijayaramarao/roomtrail-browser/actions/runs/[1-9][0-9]* "
    r"candidate-artifact-id=[1-9][0-9]* "
    r"evidence-comment=https://github\.com/vijayaramarao/roomtrail-browser/issues/2#issuecomment-[1-9][0-9]* "
    r"windows=x64 vm=disposable snapshot=restored scenarios=11 passes=11 "
    r"prior-checksum=verified prior-provenance=verified prior-source-identity=verified "
    r"candidate-checksum=verified candidate-provenance=verified candidate-source-identity=verified "
    r"sanitization=complete maintainer-review=complete -->"
)
BROAD_BEHAVIOR_GATE = re.compile(
    r"^- \[(?P<state>[ x])\] <!-- readiness-gate:public-beta/broad-behavior-review --> "
    r"(?P<label>.+)$",
    re.MULTILINE,
)
BROAD_BEHAVIOR_DESCRIPTION = (
    "Review one exact packaged Windows revision under the aggregate "
    "[broad behavior evidence protocol](docs/WINDOWS-BROAD-BEHAVIOR-REVIEW.md): human "
    "accessibility (keyboard, visible focus, screen-reader timing, 200% zoom/reflow, contrast, "
    "and reduced motion), data flows/retention, crash/log privacy and local artifacts, repeated "
    "failures/recovery, OS/scheme and popup handling, and site breakage. Closure requires all "
    "source evidence to pass, exact workflow/revision binding, remediation and full retest after "
    "failures, and the terminal machine-checked review marker; bounded evidence is not universal "
    "accessibility, privacy, security, compatibility, or WCAG conformance."
)
BROAD_BEHAVIOR_EVIDENCE = re.compile(
    r"<!-- broad-behavior-evidence "
    r"revision=(?P<revision>[0-9a-fA-F]{40}) "
    r"issue-comment=https://github\.com/vijayaramarao/roomtrail-browser/"
    r"issues/2#issuecomment-[1-9][0-9]* "
    r"packaging-run=https://github\.com/vijayaramarao/roomtrail-browser/"
    r"actions/runs/[1-9][0-9]* "
    r"accessibility=pass data-flow=pass crash-log=pass real-sites=pass "
    r"packaged-checks=pass maintainer-review=complete -->"
)


class ReadinessError(ValueError):
    """A contributor-actionable readiness policy failure."""


def section(body, heading, next_heading):
    try:
        start = body.index(heading) + len(heading)
        end = body.index(next_heading, start)
    except ValueError as error:
        raise ReadinessError(f"RELEASE-CHECKLIST.md: missing heading {error.args[0]!r}") from error
    return body[start:end]


def parse_gates(body):
    gates = []
    seen = set()
    for expected_category, headings in CATEGORIES.items():
        category_body = section(body, *headings)
        category_start = body[: body.index(headings[0])].count("\n") + 1
        for offset, line in enumerate(category_body.splitlines(), 1):
            if not ANY_CHECKBOX.match(line):
                continue
            match = ITEM.fullmatch(line)
            location = f"RELEASE-CHECKLIST.md:{category_start + offset}"
            if not match:
                raise ReadinessError(
                    f"{location}: gate must use '- [ ] <!-- readiness-gate:{expected_category}/unique-kebab-id --> description'"
                )
            category = match.group("category")
            gate_id = match.group("id")
            if category != expected_category:
                raise ReadinessError(
                    f"{location}: gate category {category!r} contradicts section {expected_category!r}"
                )
            if gate_id in seen:
                raise ReadinessError(f"{location}: duplicate readiness gate id {gate_id!r}")
            seen.add(gate_id)
            gates.append((category, gate_id, match.group("state") == "x"))
    return gates


def open_counts(gates):
    counts = Counter(category for category, _gate_id, complete in gates if not complete)
    return {category: counts[category] for category in CATEGORIES}


def render_status(counts):
    return (
        "<!-- readiness-status:start -->\n"
        "> [!WARNING]\n"
        "> **Readiness status: unsigned Windows testing preview; not a public beta or stable release; "
        "not suitable for sensitive use.**\n"
        f"> **Open gates: {counts['public-beta']} public-beta; "
        f"{counts['broad-release']} broad-release.**\n"
        "<!-- readiness-status:end -->"
    )


def placeholder_revision(revision):
    """Reject unmistakably synthetic full-length hashes without claiming Git verification."""
    normalized = revision.lower()
    for period in range(1, 21):
        unit = normalized[:period]
        if (unit * ((len(normalized) + period - 1) // period))[: len(normalized)] == normalized:
            return True
    return False


def validate(root=ROOT):
    checklist = (root / "RELEASE-CHECKLIST.md").read_text(encoding="utf-8")
    gates = parse_gates(checklist)
    real_site = REAL_SITE_GATE.search(checklist)
    if real_site and real_site.group("state") == "x":
        label = real_site.group("label")
        evidence = list(REAL_SITE_EVIDENCE.finditer(label))
        if (
            label.count("<!-- real-site-evidence ") != 1
            or len(evidence) != 1
            or evidence[0].end() != len(label)
        ):
            raise ReadinessError(
                "RELEASE-CHECKLIST.md: checked real-site-compatibility gate requires one exact "
                "terminal real-site-evidence marker"
            )
        if placeholder_revision(evidence[0].group("revision")):
            raise ReadinessError(
                "RELEASE-CHECKLIST.md: real-site-evidence revision is an obvious placeholder"
            )
    migration = PRIOR_RELEASE_MIGRATION_GATE.search(checklist)
    if migration and migration.group("state") == "x":
        label = migration.group("label")
        evidence = list(PRIOR_RELEASE_MIGRATION_EVIDENCE.finditer(label))
        if (
            not label.startswith(PRIOR_RELEASE_MIGRATION_DESCRIPTION + " ")
            or label.count("<!-- prior-release-migration-evidence ") != 1
            or len(evidence) != 1
            or evidence[0].end() != len(label)
        ):
            raise ReadinessError(
                "RELEASE-CHECKLIST.md: checked prior-release-migration gate requires one exact "
                "terminal prior-release-migration-evidence marker"
            )
        marker = evidence[0]
        prior_revision = marker.group("prior_revision")
        candidate_revision = marker.group("candidate_revision")
        if placeholder_revision(prior_revision) or placeholder_revision(candidate_revision):
            raise ReadinessError(
                "RELEASE-CHECKLIST.md: prior-release-migration-evidence revision is an obvious placeholder"
            )
        if prior_revision.lower() == candidate_revision.lower():
            raise ReadinessError(
                "RELEASE-CHECKLIST.md: migration candidate revision must differ from the prior release"
            )
        prior_version = tuple(map(int, marker.group("prior_version").split(".")))
        candidate_version = tuple(map(int, marker.group("candidate_version").split(".")))
        if candidate_version <= prior_version:
            raise ReadinessError(
                "RELEASE-CHECKLIST.md: migration candidate version must be newer than the prior release"
            )
    broad_behavior = BROAD_BEHAVIOR_GATE.search(checklist)
    if broad_behavior and broad_behavior.group("state") == "x":
        label = broad_behavior.group("label")
        evidence = list(BROAD_BEHAVIOR_EVIDENCE.finditer(label))
        if (
            not label.startswith(BROAD_BEHAVIOR_DESCRIPTION + " ")
            or label.count("<!-- broad-behavior-evidence ") != 1
            or len(evidence) != 1
            or evidence[0].end() != len(label)
        ):
            raise ReadinessError(
                "RELEASE-CHECKLIST.md: checked broad-behavior-review gate requires one exact "
                "terminal broad-behavior-evidence marker"
            )
        if placeholder_revision(evidence[0].group("revision")):
            raise ReadinessError(
                "RELEASE-CHECKLIST.md: broad-behavior-evidence revision is an obvious placeholder"
            )
    counts = open_counts(gates)
    expected = render_status(counts)
    for relative in ("RELEASE-CHECKLIST.md", "README.md", "CONTRIBUTING.md", "SECURITY.md"):
        body = (root / relative).read_text(encoding="utf-8")
        blocks = STATUS.findall(body)
        if len(blocks) != 1:
            raise ReadinessError(
                f"{relative}: expected exactly one readiness status block; copy the canonical marked block"
            )
        if blocks[0] != expected:
            raise ReadinessError(f"{relative}: stale readiness status; expected:\n{expected}")
    return gates, counts


def main():
    try:
        gates, counts = validate()
    except (OSError, ReadinessError) as error:
        print(f"readiness validation failed: {error}", file=sys.stderr)
        return 1
    complete = Counter(category for category, _gate_id, done in gates if done)
    print(
        "readiness status valid: "
        + ", ".join(
            f"{category} {complete[category]} complete/{counts[category]} open"
            for category in CATEGORIES
        )
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
