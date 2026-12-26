#!/usr/bin/env python3
"""Unit tests for MillOS scripts/blender/nb3_turntable_uv.py."""

from __future__ import annotations

import pathlib
import sys
import pytest

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
import nb3_turntable_uv as millos_nb3  # noqa: E402


def test_caster_pinned_detection() -> None:
    pinned = millos_nb3.check_caster_pinned("shop")
    assert pinned["isCasterPinned"] is True
    assert pinned["matchedCasterId"] == "shop"
    assert pinned["requiresCivicLampDepthBake"] is True

    free = millos_nb3.check_caster_pinned("forklift")
    assert free["isCasterPinned"] is False
    assert free["requiresCivicLampDepthBake"] is False


def test_style_policy_enforces_d005_d016_gates() -> None:
    millos_nb3.validate_style_policy(0.65, 0.045, "clean matte limewash")

    with pytest.raises(ValueError, match="roughness_floor"):
        millos_nb3.validate_style_policy(0.50, 0.045)

    with pytest.raises(ValueError, match="detail_variance_ceiling"):
        millos_nb3.validate_style_policy(0.65, 0.09)

    with pytest.raises(ValueError, match="banned photoreal"):
        millos_nb3.validate_style_policy(0.65, 0.045, "hyperrealistic 8k photo weathered rust")


def test_safe_outdir_blocks_public_models() -> None:
    with pytest.raises(ValueError, match="Refusing to write"):
        millos_nb3._validate_safe_outdir(pathlib.Path("/Users/nellwatson/Documents/GitHub/MillOS/public/models/forklift"))
    with pytest.raises(ValueError, match="never a GLB"):
        millos_nb3._validate_safe_outdir(pathlib.Path("/tmp/test_out.glb"))


def test_dry_run_pipeline_end_to_end(tmp_path: pathlib.Path) -> None:
    manifest = millos_nb3.run_pipeline(
        asset_id="shop",
        clay_sheet=None,
        area_refs=[],
        outdir=tmp_path / "shop_pilot",
        description="MillOS village shop",
        focal_crop_specs=["signage"],
        atlas_size=64,
        dry_run=True,
    )
    assert manifest["schema"] == "millos-nb3-turntable-uv-v1"
    assert manifest["dryRun"] is True
    assert manifest["liveNb3"] is False
    assert manifest["creditGovernance"]["tripoApiCalls"] == 0
    assert manifest["casterPinned"]["isCasterPinned"] is True
    assert manifest["styleCoherence"]["d016Coherent"] is True
    assert manifest["styleCoherence"]["roughnessMinObserved"] >= 0.65
    assert manifest["styleCoherence"]["finalDetailStd"] <= 0.045
