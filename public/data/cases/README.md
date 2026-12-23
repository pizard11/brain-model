# Multi-Subject Case Directory (`public/data/cases/`)

Raw subject NIfTI files (`*.nii.gz`) inside per-subject subdirectories are excluded via `.gitignore` so tracked files stay well below GitHub's 100 MB limit.

Tracked metadata files in this folder:
- `cases.json` — Validated case manifest driving the Case-Picker landing page (Row 0 `MNI152 Reference Atlas` + up to 5 real native-space subjects).
- `topbrain_tb56_labels.json` — Official 56-class vessel lookup table (`TB56`) from TopBrain (Zenodo `25041249`).

To selectively fetch, normalize, and validate the 5 curated subjects (2 TopBrain + 3 ISLES'24, ~270 MB total, without downloading the full 1.96 GB `.zip` or 99 GB `.7z` archives):

```powershell
uv run --with nibabel --with numpy --with remotezip python scripts/prepare_cases.py --fetch
```

To re-validate local NIfTI headers, orientations (`LPS+` vs. `LAS`), and voxel-space alignments without network access:

```powershell
uv run --with nibabel --with numpy python scripts/prepare_cases.py --validate-only
```
