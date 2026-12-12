# SPDX-License-Identifier: GPL-3.0-or-later
"""Generate and validate the shipped npm dependency CycloneDX inventory."""
import json
import shutil
import subprocess
from pathlib import Path


VOLATILE_METADATA_FIELDS = {"timestamp"}


def expected_runtime_packages(lock):
    """Return the name/version pairs npm must report with development packages omitted."""
    packages = set()
    for location, package in lock["packages"].items():
        if not location or package.get("dev"):
            continue
        name = location.rsplit("node_modules/", 1)[-1]
        packages.add((name, package["version"]))
    return packages


def component_packages(bom):
    packages = set()
    for component in bom.get("components", []):
        name = component.get("name")
        group = component.get("group")
        if group:
            name = f"{group}/{name}"
        packages.add((name, component.get("version")))
    return packages


def normalize_bom(bom):
    """Remove only optional CycloneDX run-identity fields and serialize canonically."""
    normalized = json.loads(json.dumps(bom))
    normalized.pop("serialNumber", None)
    metadata = normalized.get("metadata", {})
    for field in VOLATILE_METADATA_FIELDS:
        metadata.pop(field, None)
    return (json.dumps(normalized, indent=2, sort_keys=True) + "\n").encode()


def validate_bom(bom, lock):
    if bom.get("bomFormat") != "CycloneDX":
        raise ValueError("Runtime dependency inventory is not CycloneDX")
    if not str(bom.get("specVersion", "")).startswith("1."):
        raise ValueError("Runtime dependency inventory has no supported CycloneDX version")
    if bom.get("version") != 1:
        raise ValueError("Runtime dependency inventory has an unexpected document version")

    root = lock["packages"][""]
    root_component = bom.get("metadata", {}).get("component", {})
    if (root_component.get("name"), root_component.get("version")) != (
            root["name"], root["version"]):
        raise ValueError("Runtime dependency inventory identifies the wrong application")

    expected = expected_runtime_packages(lock)
    actual = component_packages(bom)
    if actual != expected:
        missing = sorted(expected - actual)
        unexpected = sorted(actual - expected)
        raise ValueError(
            f"Runtime dependency inventory mismatch; missing={missing}, unexpected={unexpected}"
        )


def npm_sbom():
    npm = shutil.which("npm")
    if not npm:
        raise ValueError("npm is unavailable for runtime dependency inventory generation")
    output = subprocess.check_output(
        [npm, "sbom", "--omit=dev", "--sbom-format=cyclonedx"],
        text=True,
        encoding="utf-8",
    )
    return json.loads(output)


def generate(output, lock_path=Path("package-lock.json")):
    lock = json.loads(lock_path.read_text(encoding="utf-8"))
    first = npm_sbom()
    second = npm_sbom()
    validate_bom(first, lock)
    validate_bom(second, lock)
    first_bytes = normalize_bom(first)
    if first_bytes != normalize_bom(second):
        raise ValueError("Normalized npm runtime SBOM is not deterministic")
    output.write_bytes(first_bytes)


if __name__ == "__main__":
    generate(Path("runtime-dependencies.cdx.json"))
