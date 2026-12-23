# Agent Instructions — NeuroAtlas Correlate Viewer

## Response Style
- Keep final summaries brief — high-level gestalt of what changed, what was verified, and any manual steps needed (no line-by-line values or byte counts).

## Project Conventions
- **Coordinate spaces & native-space safety:** Bundled reference atlases in `public/data/` (Row 0) must align strictly to MNI152 1 mm stereotaxic space (`182×218×182`, `1 mm` isotropic, `LAS`, `qform_code=4`, `sform_code=4`). Real clinical/angiographic subjects under `public/data/cases/<case-id>/` remain in verified native patient spaces (`LPS+` or `space-ncct` `LAS+`), stay git-ignored, and must automatically disable MNI152-only overlays.
- **Real open-source anatomy only:** Never fabricate brain geometry, CT scans, vessels, or atlas labels. Log every dataset's URL, citation, preprocessing, and license in `DATA_SOURCES.md`.
- **Educational use only / Zero PHI:** Preserve explicit educational disclaimers, defaced/cropped FOV notices on native scans, and TopBrain/TopCoW & ISLES'24 attributions.
- **File size budget:** Keep individual tracked files well under 100 MB (raw per-subject NIfTIs in `public/data/cases/*/` are excluded via `.gitignore`).
- **NiiVue 0.57 shader rule:** Discrete integer-label overlays (`intent_code=1002`) use `fragOrientShaderAtlas`, which overwrites lower layers when voxel ID is `0`. Continuous overlays (`intent_code=0` with `ZERO_TO_MAX_TRANSPARENT_BELOW_MIN`) such as Watershed Border Zones, Vascular MRA, and binary Infarct/LVO masks alpha-composite cleanly on top of discrete label layers.
- **Verification:** Run `scripts/verify_atlases.py`, `scripts/prepare_cases.py --validate-only`, `node scripts/verify_graph.ts`, `npm run build`, and a live browser check at `http://localhost:5173` after changes.
