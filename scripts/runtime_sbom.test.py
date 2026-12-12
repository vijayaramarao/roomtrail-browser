# SPDX-License-Identifier: GPL-3.0-or-later
"""Focused tests for deterministic runtime-only CycloneDX evidence."""
import copy
import importlib.util
import json
import unittest
from pathlib import Path


module_path = Path(__file__).with_name("runtime_sbom.py")
spec = importlib.util.spec_from_file_location("runtime_sbom", module_path)
runtime_sbom = importlib.util.module_from_spec(spec)
spec.loader.exec_module(runtime_sbom)


LOCK = {
    "packages": {
        "": {
            "name": "roomtrail-browser",
            "version": "0.1.0",
            "dependencies": {"runtime": "1.2.3"},
            "optionalDependencies": {"@scope/runtime": "4.5.6"},
        },
        "node_modules/runtime": {
            "version": "1.2.3",
            "peerDependencies": {"unmarked-build-only": "10.0.0"},
        },
        "node_modules/@scope/runtime": {"version": "4.5.6", "optional": True},
        "node_modules/build-only": {"version": "7.8.9", "dev": True},
        "node_modules/unmarked-build-only": {"version": "10.0.0"},
    }
}


def bom():
    return {
        "bomFormat": "CycloneDX",
        "specVersion": "1.5",
        "serialNumber": "urn:uuid:first",
        "version": 1,
        "metadata": {
            "timestamp": "2026-12-12T00:00:00Z",
            "component": {"name": "roomtrail-browser", "version": "0.1.0"},
        },
        "components": [
            {"name": "runtime", "version": "1.2.3"},
            {"group": "@scope", "name": "runtime", "version": "4.5.6"},
        ],
    }


class RuntimeSbomTests(unittest.TestCase):
    def test_accepts_exact_runtime_inventory(self):
        runtime_sbom.validate_bom(bom(), LOCK)
        self.assertNotIn(
            ("unmarked-build-only", "10.0.0"),
            runtime_sbom.expected_runtime_packages(LOCK),
        )

    def test_rejects_development_component(self):
        document = bom()
        document["components"].append({"name": "build-only", "version": "7.8.9"})
        with self.assertRaisesRegex(ValueError, "unexpected"):
            runtime_sbom.validate_bom(document, LOCK)

    def test_normalization_removes_only_volatile_identity(self):
        first = bom()
        second = copy.deepcopy(first)
        second["serialNumber"] = "urn:uuid:second"
        second["metadata"]["timestamp"] = "2026-12-13T00:00:00Z"
        self.assertEqual(runtime_sbom.normalize_bom(first), runtime_sbom.normalize_bom(second))
        normalized = json.loads(runtime_sbom.normalize_bom(first))
        self.assertNotIn("serialNumber", normalized)
        self.assertNotIn("timestamp", normalized["metadata"])


if __name__ == "__main__":
    unittest.main()
