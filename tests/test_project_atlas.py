from __future__ import annotations

import copy
import importlib.util
import json
from pathlib import Path
import unittest

ROOT = Path(__file__).resolve().parents[1]
SPEC = importlib.util.spec_from_file_location("project_atlas", ROOT / "tools/project_atlas.py")
assert SPEC and SPEC.loader
ATLAS = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(ATLAS)


class ProjectAtlasTests(unittest.TestCase):
    def setUp(self) -> None:
        self.registry = json.loads((ROOT / "knowledge/project_atlas.json").read_text(encoding="utf-8"))
        self.public = ATLAS.project_atlas(self.registry)

    def test_current_registry_covers_required_regions_and_six_independent_denominators(self) -> None:
        self.assertEqual(ATLAS.INTERNAL_SCHEMA, self.registry["schema_version"])
        self.assertEqual(set(ATLAS.REGION_IDS), {region["id"] for region in self.public["regions"]})
        dimensions = {item["id"]: item["registered_units"] for item in self.public["dimensions"]}
        self.assertEqual(set(ATLAS.DIMENSIONS), set(dimensions))
        self.assertTrue(all(count > 0 for count in dimensions.values()))
        all_units = [unit for region in self.registry["regions"] for unit in region["units"]]
        self.assertEqual(len(all_units), len({unit["id"] for unit in all_units}))
        for dimension, count in dimensions.items():
            self.assertEqual(count, sum(unit["dimension"] == dimension for unit in all_units))
            self.assertNotEqual("file", ATLAS.DIMENSIONS[dimension][1])

    def test_public_dto_has_no_source_identity_or_personal_ledger(self) -> None:
        ATLAS.validate_public(self.public)
        serialized = json.dumps(self.public, ensure_ascii=False)
        for key in (
            '"source_baselines"', '"source_refs"', '"repository"', '"root"', '"commit"',
            '"sha256"', '"personal_coverage"', '"assessed_by"', '"ai_may_not_set"',
        ):
            self.assertNotIn(key, serialized)
        for snapshot in self.registry["source_baselines"].values():
            self.assertNotIn(snapshot["commit"], serialized)
            self.assertNotIn(snapshot["root"], serialized)
        for region in self.public["regions"]:
            self.assertNotIn("personal_coverage", region)
        self.assertIsNone(self.public["scope"]["whole_project_percentage"])
        self.assertFalse(self.public["scope"]["whole_project"])

    def test_public_projection_is_deterministic_and_checked_in(self) -> None:
        projected = ATLAS.load_and_project(ROOT / "knowledge/project_atlas.json")
        self.assertEqual(projected, (ROOT / "game/project_atlas.json").read_text(encoding="utf-8"))
        self.assertEqual(projected, ATLAS.serialize(ATLAS.project_atlas(self.registry)))

    def test_every_region_explains_existence_evidence_gap_and_next_research(self) -> None:
        for region in self.public["regions"]:
            with self.subTest(region=region["id"]):
                self.assertTrue(region["existence"]["summary"])
                self.assertTrue(region["confirmed_facts"])
                self.assertTrue(region["unknowns"])
                self.assertTrue(region["next_research"])
                self.assertTrue(any(unit["dimension"] == "research_questions" for unit in region["units"]))
                simulated_regions = {"session-main", "proxy-transport", "input", "display", "guest-agent"}
                world = region["world_implementation_coverage"]
                if region["id"] in simulated_regions:
                    self.assertEqual("simulation_model", world["evidence_class"])
                    self.assertTrue(world["observable"])
                    self.assertTrue(world["executable"])
                    self.assertFalse(world["production_component_execution"])
                else:
                    self.assertEqual("unknown", world["evidence_class"])
                    self.assertFalse(any(world[key] for key in ("observable", "executable", "experimentable", "modifiable")))
                if region["id"] == "input":
                    self.assertTrue(world["experimentable"])
                    self.assertTrue(world["modifiable"])

    def test_duplicate_unit_cannot_inflate_a_denominator(self) -> None:
        changed = copy.deepcopy(self.registry)
        donor = changed["regions"][0]["units"][0]
        duplicate = copy.deepcopy(donor)
        changed["regions"][1]["units"].append(duplicate)
        with self.assertRaisesRegex(ATLAS.AtlasError, "globally unique"):
            ATLAS.project_atlas(changed)

    def test_source_binding_requires_snapshot_and_exact_file_hash(self) -> None:
        changed = copy.deepcopy(self.registry)
        changed["regions"][0]["source_refs"][0]["sha256"] = ""
        with self.assertRaisesRegex(ATLAS.AtlasError, "exact source bytes"):
            ATLAS.project_atlas(changed)
        changed = copy.deepcopy(self.registry)
        changed["regions"][0]["source_refs"][0]["snapshot"] = "unknown-snapshot"
        with self.assertRaisesRegex(ATLAS.AtlasError, "unknown snapshot"):
            ATLAS.project_atlas(changed)

    def test_source_binding_rejects_valid_shaped_hash_from_different_bytes(self) -> None:
        changed = copy.deepcopy(self.registry)
        changed["regions"][0]["source_refs"][0]["sha256"] = "0" * 64
        with self.assertRaisesRegex(ATLAS.AtlasError, "does not match current source bytes"):
            ATLAS.project_atlas(changed)

    def test_dangling_or_unversioned_relation_is_rejected(self) -> None:
        changed = copy.deepcopy(self.registry)
        changed["relations"][0]["to"] = "not-a-region"
        with self.assertRaisesRegex(ATLAS.AtlasError, "invalid endpoints"):
            ATLAS.project_atlas(changed)

    def test_ai_cannot_fill_personal_coverage(self) -> None:
        changed = copy.deepcopy(self.registry)
        changed["regions"][0]["personal_coverage"]["state"] = "mastered"
        with self.assertRaisesRegex(ATLAS.AtlasError, "player-owned"):
            ATLAS.project_atlas(changed)

    def test_unknown_world_region_cannot_claim_executable_capabilities(self) -> None:
        changed = copy.deepcopy(self.registry)
        region = next(item for item in changed["regions"] if item["id"] == "audio")
        region["world_implementation_coverage"]["executable"] = True
        with self.assertRaisesRegex(ATLAS.AtlasError, "unknown W"):
            ATLAS.project_atlas(changed)

    def test_public_validator_rejects_smuggled_source_or_personal_data(self) -> None:
        changed = copy.deepcopy(self.public)
        changed["regions"][0]["source_refs"] = [{"path": "private/source.cpp"}]
        with self.assertRaisesRegex(ATLAS.AtlasError, "Public region"):
            ATLAS.validate_public(changed)
        changed = copy.deepcopy(self.public)
        changed["regions"][0]["summary"] = self.registry["source_baselines"]["guest-agent"]["root"].rsplit("/", 1)[-1]
        with self.assertRaisesRegex(ATLAS.AtlasError, "Internal repository identity"):
            ATLAS.validate_public(changed)
        changed = copy.deepcopy(self.public)
        changed["regions"][0]["summary"] = self.registry["source_baselines"]["ontology"]["root"]
        with self.assertRaisesRegex(ATLAS.AtlasError, "Absolute path"):
            ATLAS.validate_public(changed)


if __name__ == "__main__":
    unittest.main()
