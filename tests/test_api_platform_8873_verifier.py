"""Mutation checks for the public #8873 verifier, not API Platform runtime tests."""
import hashlib
import importlib.util
import json
from pathlib import Path
import shutil
import tempfile
import unittest

ROOT = Path(__file__).resolve().parents[1]
CASE = ROOT / "pilots" / "api-platform-8873"
spec = importlib.util.spec_from_file_location("api_platform_8873_verifier", CASE / "verify.py")
verifier = importlib.util.module_from_spec(spec)
spec.loader.exec_module(verifier)


class APIPlatform8873VerifierTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory(prefix="cp-public-8873-")
        self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name) / "case"
        shutil.copytree(CASE, self.root, ignore=shutil.ignore_patterns("__pycache__", "*.pyc"))

    def read(self, name):
        return json.loads((self.root / name).read_text(encoding="utf-8"))

    def write(self, name, value):
        (self.root / name).write_text(json.dumps(value, indent=2) + "\n", encoding="utf-8")

    def reseal(self, *names):
        # Emulate a plausible author updating checksums along with a wrong edit.
        manifest = self.read("SHA256SUMS.json")
        for name in names:
            manifest["files"][name] = hashlib.sha256((self.root / name).read_bytes()).hexdigest()
        self.write("SHA256SUMS.json", manifest)

    def test_public_case_passes_without_claiming_engine_or_php_execution(self):
        result = verifier.verify(self.root)
        self.assertTrue(result["passed"])
        self.assertEqual(64, result["validation_evaluations"])
        self.assertEqual(4, result["recorded_engine_comparisons_checked"])
        self.assertEqual(4, len(result["independent_directional_controls"]))
        self.assertEqual(["missing_id", "missing_id_unknown_property", "title_only"], result["missing_id_witnesses"])
        self.assertFalse(result["php_executed"])
        self.assertFalse(result["private_engine_executed"])

    def test_unsealed_schema_edit_fails_hash_check(self):
        changed = self.read("after.schema.json")
        changed["required"] = []
        self.write("after.schema.json", changed)
        with self.assertRaisesRegex(ValueError, "SHA-256 mismatch"):
            verifier.verify(self.root)

    def test_removed_required_id_is_rejected_even_after_hash_update(self):
        changed = self.read("after.schema.json")
        changed.pop("required")
        self.write("after.schema.json", changed)
        self.reseal("after.schema.json")
        with self.assertRaisesRegex(ValueError, "After schema must add only required id"):
            verifier.verify(self.root)

    def test_unrelated_property_change_is_rejected_even_after_hash_update(self):
        changed = self.read("after.schema.json")
        changed["properties"]["title"]["type"] = "integer"
        self.write("after.schema.json", changed)
        self.reseal("after.schema.json")
        with self.assertRaisesRegex(ValueError, "After schema must add only required id"):
            verifier.verify(self.root)

    def test_wrong_engine_direction_is_rejected_after_hash_update(self):
        changed = self.read("recorded_changeproof.json")
        changed["comparisons"][1]["observed"]["structural_findings"][0]["risk"] = "BREAKING_CANDIDATE"
        self.write("recorded_changeproof.json", changed)
        self.reseal("recorded_changeproof.json")
        with self.assertRaisesRegex(ValueError, "Recorded finding mismatch: reverse"):
            verifier.verify(self.root)

    def test_missing_recorded_control_is_rejected_after_hash_update(self):
        changed = self.read("recorded_changeproof.json")
        changed["comparisons"].pop()
        self.write("recorded_changeproof.json", changed)
        self.reseal("recorded_changeproof.json")
        with self.assertRaisesRegex(ValueError, "four recorded comparisons"):
            verifier.verify(self.root)

    def test_engine_record_cannot_claim_a_public_engine_rerun(self):
        changed = self.read("recorded_changeproof.json")
        changed["private_engine_rerun_by_public_verifier"] = True
        self.write("recorded_changeproof.json", changed)
        self.reseal("recorded_changeproof.json")
        with self.assertRaisesRegex(ValueError, "must not claim to rerun"):
            verifier.verify(self.root)

    def test_unverified_integration_cannot_be_relabelled_pass(self):
        changed = self.read("provenance.json")
        changed["prepared_negative_test"]["status"] = "PASS"
        self.write("provenance.json", changed)
        self.reseal("provenance.json")
        with self.assertRaisesRegex(ValueError, "must not claim an integration pass"):
            verifier.verify(self.root)

    def test_missing_manifest_entry_is_rejected(self):
        manifest = self.read("SHA256SUMS.json")
        manifest["files"].pop("README.md")
        self.write("SHA256SUMS.json", manifest)
        with self.assertRaisesRegex(ValueError, "Manifest must cover exactly"):
            verifier.verify(self.root)

    def test_wrong_provenance_schema_hash_is_rejected_after_hash_update(self):
        changed = self.read("provenance.json")
        changed["schemas"]["schema_sha256"]["after"] = "0" * 64
        self.write("provenance.json", changed)
        self.reseal("provenance.json")
        with self.assertRaisesRegex(ValueError, "Provenance schema hash mismatch: after"):
            verifier.verify(self.root)

    def test_duplicate_json_key_is_rejected_even_after_hash_update(self):
        (self.root / "after.schema.json").write_text('{"type":"object","type":"object"}\n', encoding="utf-8")
        self.reseal("after.schema.json")
        with self.assertRaisesRegex(ValueError, "Duplicate JSON key"):
            verifier.verify(self.root)

    def test_nonfinite_json_is_rejected_even_after_hash_update(self):
        for value in ("NaN", "Infinity", "1e999"):
            with self.subTest(value=value):
                (self.root / "after.schema.json").write_text('{"type":"object","maximum":' + value + '}\n', encoding="utf-8")
                self.reseal("after.schema.json")
                with self.assertRaisesRegex(ValueError, "Non-finite JSON"):
                    verifier.verify(self.root)


if __name__ == "__main__":
    unittest.main(verbosity=2)
