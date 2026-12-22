# Data Sources & Verification Log

All bundled neuroimaging volumes are real, publicly available open-source datasets aligned to a single shared **MNI152 1 mm stereotaxic space (`182 × 218 × 182`, voxel size `1 × 1 × 1 mm`, orientation `LAS`, `qform_code=4`, `sform_code=4`)** with exact affine:

```text
[ -1   0   0   90 ]
[  0   1   0 -126 ]
[  0   0   1  -72 ]
[  0   0   0    1 ]
```

Zero patient data (PHI) is included. All bundled data files total ~4.0 MB (well under the 100 MB limit).

---

## 1. Base MRI Template — FSL MNI152 T1 1 mm Brain
- **Local file:** `public/data/MNI152_T1_1mm_brain.nii.gz` (3.22 MB)
- **Source URL:** https://raw.githubusercontent.com/stowler/brainwhere/master/utilitiesAndData/imagesFromFSL/MNI152_T1_1mm_brain.nii.gz
- **Origin / Version:** FSL standard `MNI152_T1_1mm_brain.nii.gz` (ICBM152 nonlinear 6th-generation asymmetric brain-extracted template, 1 mm)
- **License:** FSL Software License (free for non-commercial/academic educational use; see https://fsl.fmrib.ox.ac.uk/fsl/fslwiki/Licence)
- **Verification:**
  - Dimensions: `(182, 218, 182)`, `int16`, zooms `(1.0, 1.0, 1.0)` mm
  - Axcodes: `('L', 'A', 'S')`, `qform_code=4`, `sform_code=4`
  - Non-zero brain voxels: `1,827,095`

---

## 2. Cortical & Subcortical Atlas — Harvard-Oxford (1 mm)
- **Local file:** `public/data/HarvardOxford_maxprob_182.nii.gz` (0.30 MB) + `public/data/labels_harvard_oxford.csv`
- **Source URLs:**
  - 4D probabilistic volume: https://raw.githubusercontent.com/miykael/atlasreader/master/atlasreader/data/atlases/atlas_harvard_oxford.nii.gz
  - Label table: https://raw.githubusercontent.com/miykael/atlasreader/master/atlasreader/data/atlases/labels_harvard_oxford.csv
- **Origin / Version:** FSL Harvard-Oxford cortical + subcortical probabilistic atlas redistributed by `atlasreader` (113 regions total: 96 cortical + 17 subcortical)
- **License:** BSD-3-Clause (atlasreader packaging) / FSL Atlas distribution terms (Harvard-Oxford Center for Morphometric Analysis / FMRIB)
- **Preprocessing applied:**
  - Original 4D file was cropped to `(151, 194, 159, 113)` with affine translation `(76, -113, -72)`.
  - Converted to a crisp 3D `uint8` maximum-probability label volume (`max_prob >= 25%`, 1-indexed labels `1..113`, `0` = background) and placed onto the exact MNI152 `(182, 218, 182)` grid via exact integer voxel offset `[14, 13, 0]`, with `qform_code=4`, `sform_code=4`.
- **Verification:**
  - `98.04%` of non-zero voxels lie strictly inside the MNI152 brain mask (cerebellum is not included in Harvard-Oxford, giving Dice `0.7733` vs whole-brain mask).
  - Left/Right check (mean MNI X): `Left Frontal Pole = -24.7 mm`, `Right Frontal Pole = +26.1 mm`, `Left Precentral Gyrus = -33.4 mm`, `Right Precentral Gyrus = +34.6 mm`, `Left Hippocampus = -25.0 mm`, `Right Hippocampus = +26.7 mm`, `Brain-Stem = +0.6 mm`.
  - Fixed minor spelling typo in display metadata: `Ventrical` → `Ventricle`.

---

## 3. Arterial Territories Atlas — Johns Hopkins Digital 3D Brain MRI Arterial Territories Atlas
- **Local files:**
  - `public/data/ArterialAtlas_level2_182.nii.gz` (0.20 MB — 4 major bilateral territories + lateral ventricles, IDs `1..10`)
  - `public/data/ArterialAtlas_182.nii.gz` (0.23 MB — 30 arterial sub-territories + lateral ventricles, IDs `1..32`)
  - `public/data/ArterialAtlasLables.txt` (original upstream label file, preserved verbatim)
- **Source URLs (official author GitHub mirror of NITRC `arterialatlas`):**
  - Repository: https://github.com/Chin-Fu-Liu/Arterial_Atlas
  - `Atlas_182/ArterialAtlas.nii`: https://raw.githubusercontent.com/Chin-Fu-Liu/Arterial_Atlas/main/data/Atlas_182/ArterialAtlas.nii
  - `Atlas_182/ArterialAtlas_level2.nii`: https://raw.githubusercontent.com/Chin-Fu-Liu/Arterial_Atlas/main/data/Atlas_182/ArterialAtlas_level2.nii
  - `ArterialAtlasLables.txt`: https://raw.githubusercontent.com/Chin-Fu-Liu/Arterial_Atlas/main/data/ArterialAtlasLables.txt
  - NITRC project page: https://www.nitrc.org/projects/arterialatlas
- **Citation:** Liu, C. F., Hsu, J., Xu, X., et al. (2023). *Digital 3D Brain MRI Arterial Territories Atlas*. Scientific Data, 10, 74. https://doi.org/10.1038/s41597-022-01923-0 (PMC9899211)
- **License:** Creative Commons Attribution-ShareAlike 4.0 International (CC BY-SA 4.0)
- **Critical preprocessing & alignment fix:**
  - Upstream `Atlas_182/*.nii` files had shape `(182, 218, 182, 1)` (trailing singleton axis) and an **unset translation** (`[-1,0,0,0; 0,1,0,0; 0,0,1,0; 0,0,0,1]`).
  - Squeezed to 3D `uint8`, assigned the exact FSL MNI152 affine `(-1,0,0,90; 0,1,0,-126; 0,0,1,-72; 0,0,0,1)` with `qform_code=4`, `sform_code=4`, and gzip-compressed (`14.4 MB` → `~0.2 MB` each).
- **Verification:**
  - Whole-brain overlap with `MNI152_T1_1mm_brain.nii.gz`: **Dice = `0.9458`** (`92.40%` inside brain mask), strictly higher than X-flipped (`0.9344`) and Y-flipped (`0.8313`).
  - Left/Right check: **100% of odd IDs (Left) have negative MNI X (`-5.8` to `-46.9 mm`)** and **100% of even IDs (Right) have positive MNI X (`+8.8` to `+50.3 mm`)**.
  - **Upstream label-table typos corrected in `public/data/atlases.json`:**
    - ID `10` (`MCAPR`): upstream TXT listed `MCAPL` (verified MNI X = `+47.0 mm`, R)
    - ID `12` (`MCATR`): upstream TXT listed `MCATL` (verified MNI X = `+50.3 mm`, R)
    - ID `14` (`MCAOR`): upstream TXT listed `MCAOL` (verified MNI X = `+41.5 mm`, R)
    - ID `16` (`MCAIR`): upstream TXT listed `MCAIL` (verified MNI X = `+38.1 mm`, R)
    - ID `17` (`PCATL`): upstream TXT listed Level2 label `PCAR` (verified Level2 intensity `5`, MNI X = `-38.6 mm`, L)
    - ID `18` (`PCATR`): upstream TXT listed Level2 label `PCAL` (verified Level2 intensity `6`, MNI X = `+41.6 mm`, R)

---

## 4. Vascular Overlay Slot — Circle of Willis (Optional, Not Bundled)
- **Why not auto-downloaded:** NITRC's direct file download endpoint is protected by an interactive bot-verification gate (Anubis), so no automated download was attempted.
- **Drop-in slot path:** `public/data/vascular/circle_of_willis_mni152.nii.gz`
- **Recommended public sources (manual download):**
  - Bravissima (Human Brain Artery NIfTI Atlas in MNI152): https://www.nitrc.org/projects/bravissima
  - TopCoW Circle of Willis datasets (Zenodo): https://zenodo.org/records/15692630
- The viewer automatically detects this file on startup and enables the **Vascular (Circle of Willis)** layer toggle and opacity slider when present.

---

## 5. Derived Border-Zone / Watershed Atlas (v2)
- **Local file:** `public/data/BorderZone_182.nii.gz` (0.10 MB)
- **Generated by:** `scripts/fix_headers_and_borderzones.py`
- **Method:** 3D morphological 6-connected binary dilation (3 iterations, ~3 mm radius) applied directly to the verified Johns Hopkins `ArterialAtlas_level2_182.nii.gz` and `ArterialAtlas_182.nii.gz` labels, restricted to brain parenchyma (`L2 in 1..8`).
  - `1` / `2`: Left / Right ACA–MCA cortical border zone
  - `3` / `4`: Left / Right MCA–PCA cortical border zone
  - `5` / `6`: Left / Right internal (deep) MCA–lenticulostriate border zone
  - `7` / `8`: Left / Right cerebellar SCA–PICA/AICA border zone
- **Header cleanup (v2 bug fix):** All label NIfTI files (`ArterialAtlas_level2_182.nii.gz`, `ArterialAtlas_182.nii.gz`, `HarvardOxford_maxprob_182.nii.gz`, `BorderZone_182.nii.gz`) were normalized with `cal_min=0.0`, `cal_max=0.0`, `intent_code=1002` (`NIFTI_INTENT_LABEL`), `qform_code=4`, `sform_code=4`, `dtype=uint8` to prevent inheriting the T1 template's `3000–8000` display window.
- **Verification script:** `scripts/verify_atlases.py`

---

## 6. v3 Placeholder Hooks (Not Yet Bundled)
- **Deep Nuclei (Harvard-Oxford Subcortical):** `/public/data/v3/harvard_oxford_subcortical_182.nii.gz`
- **White-Matter Tracts (JHU-ICBM-DTI-81):** `/public/data/v3/jhu_icbm_dti_81_182.nii.gz`
- Both slots are probed cleanly at startup via `probeV3Slots()` in `src/data/loader.ts`.

---

## 7. Starter Clinical Pearls
- **Local file:** `public/data/pearls.json`
- Editable JSON file with starter neuroanatomy and vascular territory summaries, all explicitly marked `Starter · Needs clinical review` and for educational use only.
