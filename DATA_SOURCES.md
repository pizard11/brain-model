# Data Sources & Verification Log

All bundled neuroimaging volumes are real, publicly available open-source datasets aligned to a single shared **MNI152 1 mm stereotaxic space (`182 × 218 × 182`, voxel size `1 × 1 × 1 mm`, orientation `LAS`, `qform_code=4`, `sform_code=4`)** with exact affine:

```text
[ -1   0   0   90 ]
[  0   1   0 -126 ]
[  0   0   1  -72 ]
[  0   0   0    1 ]
```

Zero patient data (PHI) is included. All bundled data files total ~9.1 MB (well under the 100 MB limit).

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

## 4. Base CT Template — Rorden et al. (2012) Clinical Toolbox (`scct_unsmooth.nii`)
- **Local file:** `public/data/MNI152_CT_182.nii.gz` (4.69 MB)
- **Source URL:** https://raw.githubusercontent.com/neurolabusc/Clinical/master/Tutorial/high_res/scct_unsmooth.nii
- **Repository:** https://github.com/neurolabusc/Clinical
- **Citation:** Rorden, C., Bonilha, L., Fridriksson, J., Bender, B., & Karnath, H. O. (2012). *Age-specific CT and MRI templates for spatial normalization*. NeuroImage, 61(4), 957–965. https://doi.org/10.1016/j.neuroimage.2012.03.020
- **License:** BSD-2-Clause License (`neurolabusc/Clinical`)
- **Preprocessing (`scripts/prepare_ct_and_vascular.py`):**
  - Source volume (`181×217×181`, 1 mm isotropic, `RAS`, already in Hounsfield Units `-1024..1252.8 HU`) was resampled strictly to the exact MNI152 `182×218×182` `LAS` affine using linear interpolation (`order=1`, `cval=-1000.0`) to avoid bone-edge Gibbs ringing.
  - Stored as `int16` with `scl_slope=1.0`, `scl_inter=0.0`, `cal_min=0.0`, `cal_max=80.0`, `intent_code=0`, `qform_code=4`, `sform_code=4`.
- **Verification:**
  - Air corner median `-1024 HU`, ventricular CSF median `-4 HU`, brain parenchyma median `30 HU`, `98.66%` of MNI152 T1 brain mask within `[-10, 90] HU`, calvarium p99 `1167 HU`.

---

## 5. Vascular Arterial Tree Atlas — Mouches & Forkert (2019) TOF-MRA
- **Local file:** `public/data/vascular/MNI152_Vascular_MRA_182.nii.gz` (0.41 MB)
- **Source URL:** https://ndownloader.figshare.com/files/14460467 (Figshare DOI: https://doi.org/10.6084/m9.figshare.7026179.v1 — `vesselProbabilities.nii.gz`)
- **Citation:** Mouches, P., & Forkert, N. D. (2019). *A statistical atlas of cerebral arteries generated using multi-center MRA datasets from healthy subjects*. Scientific Data, 6(1), 29. https://doi.org/10.1038/s41597-019-0034-5
- **License:** CC0 1.0 Universal (Public Domain Dedication)
- **Preprocessing (`scripts/prepare_ct_and_vascular.py`):**
  - Source volume (`364×436×364`, 0.5 mm isotropic, exact 2× aligned MNI152 `LAS` grid, probability `0..100%`) was downsampled via exact 2×2×2 block **max pooling** to preserve thin Circle of Willis, ACom, PCom, and distal branch continuity.
  - Thresholded noise `< 1%` to zero and saved as `uint8` (`0..100`) with `intent_code=0`, `qform_code=4`, `sform_code=4`.
- **Verification:**
  - Exact MNI152 alignment (`Z = -67..+82 mm`, matching T1 top `+81 mm`), symmetric bilateral ICA/CoW/MCA trajectories, continuous alpha-compositing over discrete territory labels and Clot Dropper in NiiVue 0.57.
- **Fallback / optional vascular drop-in slots:**
  - `public/data/vascular/circle_of_willis_mni152.nii.gz` (fallback slot if primary MRA atlas is removed; e.g., Bravissima or TopCoW).
  - `public/data/vascular/cta_mni152.nii.gz` (optional CT Angiography drop-in slot; no login-free public MNI152 CTA template currently bundled).

---

## 6. Derived Watershed Border-Zone Atlas
- **Local file:** `public/data/BorderZone_182.nii.gz` (0.10 MB)
- **Generated by:** `scripts/fix_headers_and_borderzones.py`
- **Usage:** Standalone toggleable "Watershed Border Zones" anatomy layer rendered via NiiVue continuous alpha-compositing (`intent_code=0` at runtime, `cal_min=0.5`, `cal_max=8.0`).
- **Method:** 3D morphological 6-connected binary dilation (3 iterations, ~3 mm radius) applied directly to the verified Johns Hopkins `ArterialAtlas_level2_182.nii.gz` and `ArterialAtlas_182.nii.gz` labels, restricted to brain parenchyma (`L2 in 1..8`).
  - `1` / `2`: Left / Right ACA–MCA cortical border zone
  - `3` / `4`: Left / Right MCA–PCA cortical border zone
  - `5` / `6`: Left / Right internal (deep) MCA–lenticulostriate border zone
  - `7` / `8`: Left / Right cerebellar SCA–PICA/AICA border zone
- **Header cleanup:** All discrete label NIfTI files (`ArterialAtlas_level2_182.nii.gz`, `ArterialAtlas_182.nii.gz`, `HarvardOxford_maxprob_182.nii.gz`, `BorderZone_182.nii.gz`) were normalized with `cal_min=0.0`, `cal_max=0.0`, `intent_code=1002` (`NIFTI_INTENT_LABEL`), `qform_code=4`, `sform_code=4`, `dtype=uint8` to prevent inheriting the T1 template's `3000–8000` display window.
- **Verification script:** `scripts/verify_atlases.py`

---

## 7. v3 Placeholder Hooks (Not Yet Bundled)
- **Deep Nuclei (Harvard-Oxford Subcortical):** `/public/data/v3/harvard_oxford_subcortical_182.nii.gz`
- **White-Matter Tracts (JHU-ICBM-DTI-81):** `/public/data/v3/jhu_icbm_dti_81_182.nii.gz`
- Both slots are probed cleanly at startup via `probeV3Slots()` in `src/data/loader.ts`.

---

## 8. Starter Clinical Pearls
- **Local file:** `public/data/pearls.json`
- Editable JSON file with starter neuroanatomy and vascular territory summaries, all explicitly marked `Starter · Needs clinical review` and for educational use only.

---

## 9. Multi-Subject Native-Space Cases (`public/data/cases/`, git-ignored raw NIfTIs)

To stay well under GitHub's 100 MB per-file limit, only the validated case manifest (`public/data/cases/cases.json`) and 56-class vessel lookup table (`public/data/cases/topbrain_tb56_labels.json`) are tracked in git, while raw subject NIfTI folders (`public/data/cases/*/`) are excluded in `.gitignore` and lazy-loaded on selection.

### 9A. TopBrain Segmentation Challenge for Whole-Brain Vessel Anatomy (Dec 2026 Release)
- **Subjects configured:** `topbrain-025` (`topcow-025`, complete patent 56-class arterial/venous reference) and `topbrain-006` (`topcow-006`, Left ICA C1–C7 & Left M2 MCA occlusion + dural sinus occlusion annotations).
- **Source URL / DOI:** https://zenodo.org/records/25041249 (`10.5281/zenodo.25041249`, `TopBrain_Data_Release_TB56_Stenosis_121026.zip`)
- **Citations:**
  - Yang, K., Shi, P., Huang, H., Musio, F., Baazaoui, H., et al. (2026). *TopBrain segmentation challenge for whole brain vessel anatomy*. medRxiv (`10.64898/2026.05.28.26354312v1`).
  - Yang, K., Musio, F., Ma, Y., Juchler, N., Paetzold, J. C., et al. (2026). *The TopCoW Challenge—Topology-Aware Circle of Willis Segmentation for CT and MR Angiography*. NEJM AI, 3(8), AIdbp2500994.
- **License:** OpenData Swiss Terms of Use — Open non-commercial use permitted with mandatory source attribution (commercial use requires prior owner permission).
- **Download & alignment handling (`scripts/prepare_cases.py`):**
  - Instead of downloading the full 1.96 GB `.zip`, `scripts/prepare_cases.py --fetch` uses HTTP `Range` requests (`remotezip`) to extract only the 2 selected paired `CTA` + `TOF-MRA` scans, their 56-class `TB56` masks, `labelmap_topbrain_tb56.txt`, and `stenosis/*.json` (~115 MB total). You can also pass `--local-topbrain-zip <path>` if already downloaded.
  - Both `CTA` and `TOF-MRA` are in native `LPS+` orientation (`sform_code=2`; `qform`/`sform` synchronized during prep) and are **not cross-registered** between CTA and MRA. `prepare_cases.py` validates each sequence against its paired `TB56` mask (`cta_native` vs `mra_native`) so switching `CTA ↔ TOF-MRA` automatically swaps the matching native mask and snaps to the corresponding vessel landmark.

### 9B. ISLES'24 — Real-World Longitudinal Multimodal Acute Stroke Dataset
- **Subjects configured:** `isles24-0005` (`sub-stroke0005`, Left M1 MCA LVO, 56.0 mL infarct), `isles24-0002` (`sub-stroke0002`, Right M1 MCA LVO, 184.4 mL infarct), and `isles24-0001` (`sub-stroke0001`, Left M1/M2 MCA LVO, 7.6 mL focal infarct post-TICI 2c EVT).
- **Source URL / DOI:** https://zenodo.org/records/16748089 (`10.5281/zenodo.16748089`; individual subject BIDS files fetched selectively from the public `MedOtter/isles2024` mirror so the solid 99 GB `train.7z` archive does not need to be downloaded wholesale, or pass `--local-isles-dir <path>`).
- **Citations:**
  - Riedel, E. O., de la Rosa, E., Baran, T. A., Hernandez Petzsche, M., et al. (2024). *ISLES'24 – A Real-World Longitudinal Multimodal Stroke Dataset*. arXiv:2408.11142 / arXiv:2408.09259.
  - de la Rosa, E., Su, R., Reyes, M., Wiest, R., et al. (2024). *ISLES'24: Final Infarct Prediction with Multimodal Imaging and Clinical Data*. arXiv:2408.10966.
- **License:** Creative Commons Attribution-NonCommercial-ShareAlike 4.0 International (`CC BY-NC-SA 4.0`).
- **Preprocessing & alignment verification (`scripts/prepare_cases.py`):**
  - Uses admission `raw_data/..._ncct.nii.gz` together with `derivatives/` (`space-ncct` `CTA`, follow-up `DWI`, `ADC`, `lesion-msk`, `lvo-msk`, `cow-msk`; 450 MB 4D `CTP` skipped).
  - Verified exact voxel-grid and 4×4 affine match (`LAS+`) across all 7 volumes per subject; `qform`/`sform` codes synchronized, `float64` `DWI`/`ADC` cast to `float32`, and masks cast to `uint8` (`intent_code=1002`) with zero coordinate change.

### 9C. OpenNeuro `ds000244` — Individual Brain Charting (IBC, Healthy Normal Structural MRI)
- **Subjects configured:** `openneuro-ibc-01` (`ds000244-sub-01`, `ses-00` healthy adult volunteer with `T1w`, `T2w SPACE`, and `3D FLAIR`, ~46.1 MB normalized).
- **Source URL / DOI:** https://openneuro.org/datasets/ds000244 (`doi:10.18112/openneuro.ds000244.v1.0.0`, direct public S3 `s3://openneuro.org/ds000244/`).
- **Citation:** Pinho, A. L., Amadon, A., Ruest, T., Fabre, M., Dohmatob, E., Denghien, I., ... & Thirion, B. (2018). *Individual Brain Charting, a high-resolution fMRI dataset for cognitive mapping*. Scientific Data, 5, 180105.
- **License:** Creative Commons Zero (`CC0 1.0`) — Public Domain Dedication (commercial use permitted).
- **Preprocessing & header audit (`scripts/prepare_cases.py`):**
  - `T1w` (`240×256×160`, `1.0×1.0×1.1 mm`, `PSR+`, oblique `0.0°`, `float32`), `T2w` (`256×256×176`, `0.90×0.90×0.90 mm`, `PSR+`, oblique `0.2°`, `float32`), and `FLAIR` (`512×512×160`, `0.45×0.45×0.90 mm`, `PSR+`, oblique `0.2°`, `float64 → float32`).
  - Kept in separate native scanner grids (`t1_native`, `t2_native`, `flair_native`) with `qform`/`sform` synchronized (`code=1`).

### 9D. OpenNeuro `ds004889` — Stroke Outcome Optimization Project (SOOP, Acute Ischemic Stroke MRI)
- **Subjects configured:**
  - `soop-sub-36` (`ds004889-sub-36`, 85F, NIHSS 15, cardioembolic acute left hemispheric infarct, `26.8 mL`, ~17.1 MB normalized).
  - `soop-sub-38` (`ds004889-sub-38`, 89+F, NIHSS 12, large-artery atherosclerosis focal left hemispheric infarct, `2.2 mL`, ~16.3 MB normalized).
- **Source URL / DOI:** https://openneuro.org/datasets/ds004889 (`doi:10.18112/openneuro.ds004889.v1.1.2`, direct public S3 `s3://openneuro.org/ds004889/`).
- **Authors:** Chris Rorden, John Absher, & Roger Newman-Norlund (University of South Carolina).
- **License:** Creative Commons Zero (`CC0 1.0`) — Public Domain Dedication (commercial use permitted).
- **Preprocessing & header audit (`scripts/prepare_cases.py`):**
  - `DWI` Trace and `ADC` volumes shipped with a trailing singleton axis `(240, 240, Z, 1)` which was squeezed to 3D `(240, 240, Z)`.
  - Verified exact voxel-grid and affine match (`LAS+`, `qform=sform=2`, oblique `5.12°` for `sub-36` and `2.42°` for `sub-38`) across `DWI`, `ADC`, and `lesionAcute` mask (`dwi_native`).
  - `ADC` values audited in **`10⁻⁶ mm²/s`** (`p50=1059–1329`, `p98=2980–3230`), cast `float64 → float32`. Acute lesion masks saved as `uint8` (`intent_code=1002`).
  - `T1w` (`RAS+`, oblique `14.42°`/`6.82°`) and `FLAIR` (`RAS+`, oblique `13.07°`/`3.31°`) cast `float64 → float32` and isolated into `t1_native` and `flair_native`.
