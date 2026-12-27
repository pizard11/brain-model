"""Prepare, normalize, and validate multi-subject neuroimaging cases for NeuroAtlas.

Why selective per-subject fetching is used:
- TopBrain (Zenodo 25041249, Dec 2026 release) distributes a 1.96 GB `.zip` archive.
  Because `.zip` stores a central directory at EOF, we extract ONLY the 2 selected
  paired CTA + TOF-MRA + 56-class TB56 subjects via HTTP Range requests (~115 MB total)
  instead of downloading the full 1.96 GB archive.
- ISLES'24 (Zenodo 16748089) distributes a solid 99 GB `train.7z` archive that cannot
  and should not be auto-downloaded wholesale. When `--fetch` is used without
  `--local-isles-dir`, only the 3 selected acute stroke subjects (`NCCT` + `space-ncct`
  `CTA`, `DWI`, `ADC`, `lesion-msk`, `lvo-msk`, `cow-msk`, skipping 450 MB 4D CTP)
  are fetched selectively from the public BIDS mirror (`MedOtter/isles2024`).

Validation checks performed before writing `public/data/cases/cases.json`:
1. Verifies NIfTI-1 headers, dimensions, voxel spacing, qform/sform codes, and
   orientation axcodes (`LPS+` vs `LAS`).
2. Normalizes qform/sform consistency, casts `float64` scalar derivatives (`DWI`, `ADC`)
   to `float32` (`intent_code=0`), and casts discrete masks (`TB56`, `lesion-msk`,
   `lvo-msk`, `cow-msk`) to `uint8` (`intent_code=1002`) with zero voxel distortion.
3. Enforces strict voxel-space and 4x4 affine alignment (`atol=1e-2`) across all
   sequences and masks sharing an alignment group (`spaceId`), and isolates un-coregistered
   multi-modality native scans (TopBrain paired CTA vs TOF-MRA) into separate `spaceId`
   groups so mismatched masks can never be overlaid.

Usage:
  uv run --with nibabel --with numpy --with remotezip python scripts/prepare_cases.py --fetch
  uv run --with nibabel --with numpy python scripts/prepare_cases.py --validate-only
"""

from __future__ import annotations

import argparse
import csv
import gzip
import io
import json
import os
import re
import urllib.request
import zipfile
from pathlib import Path
from typing import Any

import nibabel as nib
import numpy as np

ROOT = Path(__file__).resolve().parent.parent
CASES_DIR = ROOT / "public" / "data" / "cases"
MANIFEST_PATH = CASES_DIR / "cases.json"
TB56_LABELS_PATH = CASES_DIR / "topbrain_tb56_labels.json"

TOPBRAIN_ZENODO_RECORD = "https://zenodo.org/records/25041249"
TOPBRAIN_ZIP_URL = (
    "https://zenodo.org/api/records/25041249/files/"
    "TopBrain_Data_Release_TB56_Stenosis_121026.zip/content"
)
TOPBRAIN_PREFIX = "TopBrain_Data_Release_TB56_Stenosis_121026"

ISLES24_ZENODO_RECORD = "https://zenodo.org/records/16748089"
ISLES24_MIRROR_RAW = "https://huggingface.co/datasets/MedOtter/isles2024/resolve/main"

OPENNEURO_S3_BASE = "https://s3.amazonaws.com/openneuro.org"
OPENNEURO_IBC_URL = "https://openneuro.org/datasets/ds000244"
OPENNEURO_SOOP_URL = "https://openneuro.org/datasets/ds004889"

OPENNEURO_NORMAL_SUBJECTS = [
    {
        "case_id": "openneuro-ibc-01",
        "subject_code": "ds000244-sub-01",
        "title": "IBC Normal #01 (T1/T2/FLAIR)",
        "dataset": "OpenNeuro IBC (CC0)",
        "pathology_summary": (
            "Healthy adult structural MRI reference (T1w, T2w SPACE, 3D FLAIR; "
            "no acute infarction, mass, or vascular abnormality)"
        ),
        "s3_files": {
            "T1": ("ds000244/sub-01/ses-00/anat/sub-01_ses-00_T1w.nii.gz", "t1.nii.gz"),
            "T2": ("ds000244/sub-01/ses-00/anat/sub-01_ses-00_acq-spc_T2w.nii.gz", "t2.nii.gz"),
            "FLAIR": ("ds000244/sub-01/ses-00/anat/sub-01_ses-00_FLAIR.nii.gz", "flair.nii.gz"),
        },
    },
]

OPENNEURO_SOOP_SUBJECTS = [
    {
        "case_id": "soop-sub-36",
        "subject_code": "ds004889-sub-36",
        "title": "SOOP Acute Stroke #36",
        "dataset": "OpenNeuro SOOP (CC0)",
        "clinical_summary": "85F · NIHSS 15 · Cardioembolic acute ischemic stroke",
        "base_pathology": "Acute left hemispheric ischemic stroke (85F, NIHSS 15, cardioembolism)",
        "s3_files": {
            "T1": ("ds004889/sub-36/anat/sub-36_T1w.nii.gz", "t1.nii.gz"),
            "FLAIR": ("ds004889/sub-36/anat/sub-36_FLAIR.nii.gz", "flair.nii.gz"),
            "DWI": ("ds004889/sub-36/dwi/sub-36_rec-TRACE_dwi.nii.gz", "dwi.nii.gz"),
            "ADC": ("ds004889/sub-36/dwi/sub-36_rec-ADC_dwi.nii.gz", "adc.nii.gz"),
            "MASK": (
                "ds004889/derivatives/lesion_masks/sub-36/dwi/sub-36_space-TRACE_desc-lesionAcute_mask.nii.gz",
                "infarct_mask.nii.gz",
            ),
        },
    },
    {
        "case_id": "soop-sub-38",
        "subject_code": "ds004889-sub-38",
        "title": "SOOP Acute Stroke #38",
        "dataset": "OpenNeuro SOOP (CC0)",
        "clinical_summary": "89+F · NIHSS 12 · Large-artery atherosclerosis acute ischemic stroke",
        "base_pathology": "Focal acute left hemispheric ischemic stroke (89+F, NIHSS 12, large-artery atherosclerosis)",
        "s3_files": {
            "T1": ("ds004889/sub-38/anat/sub-38_T1w.nii.gz", "t1.nii.gz"),
            "FLAIR": ("ds004889/sub-38/anat/sub-38_FLAIR.nii.gz", "flair.nii.gz"),
            "DWI": ("ds004889/sub-38/dwi/sub-38_rec-TRACE_dwi.nii.gz", "dwi.nii.gz"),
            "ADC": ("ds004889/sub-38/dwi/sub-38_rec-ADC_dwi.nii.gz", "adc.nii.gz"),
            "MASK": (
                "ds004889/derivatives/lesion_masks/sub-38/dwi/sub-38_space-TRACE_desc-lesionAcute_mask.nii.gz",
                "infarct_mask.nii.gz",
            ),
        },
    },
]

TOPBRAIN_SUBJECTS = [
    {
        "case_id": "topbrain-025",
        "pat_id": "025",
        "title": "TopBrain #025",
        "subtitle": "Paired CTA + TOF-MRA · 56-Class Whole-Brain Vessels (TB56)",
        "pathology_summary": (
            "Complete Circle of Willis & 56-class arterial/venous reference "
            "(patent vessels, no focal stenosis; paired native CTA + TOF-MRA)"
        ),
    },
    {
        "case_id": "topbrain-006",
        "pat_id": "006",
        "title": "TopBrain #006",
        "subtitle": "Paired CTA + TOF-MRA · Left ICA & M2 Occlusion (TB56)",
        "pathology_summary": (
            "Left ICA (C1–C7) & Left M2 MCA occlusion on CTA/TOF-MRA "
            "+ straight/superior sagittal sinus occlusion annotations (TB56 mask)"
        ),
    },
]

ISLES24_SUBJECTS = [
    {
        "case_id": "isles24-0005",
        "sub_id": "sub-stroke0005",
        "title": "ISLES'24 #0005",
        "subtitle": "Acute Left M1 MCA LVO · Longitudinal NCCT / CTA / DWI / ADC",
        "base_pathology": "Acute Left M1 MCA LVO stroke · Left striatocapsular & opercular infarct",
    },
    {
        "case_id": "isles24-0002",
        "sub_id": "sub-stroke0002",
        "title": "ISLES'24 #0002",
        "subtitle": "Acute Right M1 MCA LVO · Longitudinal NCCT / CTA / DWI / ADC",
        "base_pathology": "Acute Right M1 MCA LVO stroke · Large right hemispheric MCA territory infarct",
    },
    {
        "case_id": "isles24-0001",
        "sub_id": "sub-stroke0001",
        "title": "ISLES'24 #0001",
        "subtitle": "Acute Left M1/M2 MCA LVO · Longitudinal NCCT / CTA / DWI / ADC",
        "base_pathology": "Acute Left M1/M2 MCA LVO stroke · Focal left insular-opercular infarct post-EVT",
    },
]

# TopCoW 12-class subset used in ISLES'24 cow-msk.nii.gz
ISLES_COW_LABELS = [
    {"id": 1, "code": "BA", "name": "Basilar Artery (BA)", "color": [255, 0, 182]},
    {"id": 2, "code": "R-PCA", "name": "Right PCA (P1/P2)", "color": [0, 159, 255]},
    {"id": 3, "code": "L-PCA", "name": "Left PCA (P1/P2)", "color": [154, 77, 66]},
    {"id": 4, "code": "R-ICA", "name": "Right Distal ICA", "color": [0, 255, 190]},
    {"id": 5, "code": "R-M1", "name": "Right MCA (M1)", "color": [120, 63, 193]},
    {"id": 6, "code": "L-ICA", "name": "Left Distal ICA", "color": [31, 150, 152]},
    {"id": 7, "code": "L-M1", "name": "Left MCA (M1)", "color": [255, 172, 253]},
    {"id": 8, "code": "R-PCom", "name": "Right PCom", "color": [177, 204, 113]},
    {"id": 9, "code": "L-PCom", "name": "Left PCom", "color": [241, 8, 92]},
    {"id": 10, "code": "ACom", "name": "ACom", "color": [254, 143, 66]},
    {"id": 11, "code": "R-ACA", "name": "Right ACA (A1/A2)", "color": [221, 0, 255]},
    {"id": 12, "code": "L-ACA", "name": "Left ACA (A1/A2)", "color": [245, 196, 48]},
    {"id": 15, "code": "3rd-A2", "name": "Accessory / 3rd A2", "color": [2, 173, 36]},
]

TB56_FULL_NAMES: dict[str, str] = {
    "BA": "Basilar Artery (BA)",
    "R-P1P2": "Right Posterior Cerebral Artery (P1/P2)",
    "L-P1P2": "Left Posterior Cerebral Artery (P1/P2)",
    "R-ICA-C6-C7": "Right Internal Carotid Artery (C6–C7 Ophthalmic/Communicating)",
    "R-M1": "Right Middle Cerebral Artery (M1 Sphenoidal)",
    "L-ICA-C6-C7": "Left Internal Carotid Artery (C6–C7 Ophthalmic/Communicating)",
    "L-M1": "Left Middle Cerebral Artery (M1 Sphenoidal)",
    "R-Pcom": "Right Posterior Communicating Artery (PCom)",
    "L-Pcom": "Left Posterior Communicating Artery (PCom)",
    "Acom": "Anterior Communicating Artery (ACom)",
    "R-A1A2": "Right Anterior Cerebral Artery (A1/A2)",
    "L-A1A2": "Left Anterior Cerebral Artery (A1/A2)",
    "R-A3": "Right Pericallosal ACA (A3)",
    "L-A3": "Left Pericallosal ACA (A3)",
    "3rd-A2": "Median / Triplicated ACA (3rd-A2)",
    "3rd-A3": "Median / Triplicated Distal ACA (3rd-A3)",
    "R-M2": "Right MCA Insular Branches (M2)",
    "R-M3": "Right MCA Opercular Branches (M3)",
    "L-M2": "Left MCA Insular Branches (M2)",
    "L-M3": "Left MCA Opercular Branches (M3)",
    "R-P3P4": "Right Distal PCA (P3/P4)",
    "L-P3P4": "Left Distal PCA (P3/P4)",
    "R-VA": "Right Vertebral Artery (VA)",
    "L-VA": "Left Vertebral Artery (VA)",
    "R-SCA": "Right Superior Cerebellar Artery (SCA)",
    "L-SCA": "Left Superior Cerebellar Artery (SCA)",
    "R-AICA": "Right Anterior Inferior Cerebellar Artery (AICA)",
    "L-AICA": "Left Anterior Inferior Cerebellar Artery (AICA)",
    "R-PICA": "Right Posterior Inferior Cerebellar Artery (PICA)",
    "L-PICA": "Left Posterior Inferior Cerebellar Artery (PICA)",
    "R-AChA": "Right Anterior Choroidal Artery (AChA)",
    "L-AChA": "Left Anterior Choroidal Artery (AChA)",
    "R-OA": "Right Ophthalmic Artery (OA)",
    "L-OA": "Left Ophthalmic Artery (OA)",
    "R-ICA-C1-C5": "Right Proximal/Cavernous ICA (C1–C5)",
    "L-ICA-C1-C5": "Left Proximal/Cavernous ICA (C1–C5)",
    "VoG": "Vein of Galen (VoG)",
    "StS": "Straight Sinus (StS)",
    "R-ICV": "Right Internal Cerebral Vein (ICV)",
    "L-ICV": "Left Internal Cerebral Vein (ICV)",
    "R-BVR": "Right Basal Vein of Rosenthal (BVR)",
    "L-BVR": "Left Basal Vein of Rosenthal (BVR)",
    "SSS": "Superior Sagittal Sinus (SSS)",
    "ConS": "Confluence of Sinuses / Torcular (ConS)",
    "R-TS": "Right Transverse Sinus (TS)",
    "L-TS": "Left Transverse Sinus (TS)",
    "R-SigS": "Right Sigmoid Sinus (SigS)",
    "L-SigS": "Left Sigmoid Sinus (SigS)",
    "R-ECA": "Right External Carotid Artery (ECA)",
    "L-ECA": "Left External Carotid Artery (ECA)",
    "R-STA": "Right Superficial Temporal Artery (STA)",
    "L-STA": "Left Superficial Temporal Artery (STA)",
    "R-MaxA": "Right Maxillary Artery (MaxA)",
    "L-MaxA": "Left Maxillary Artery (MaxA)",
    "R-MMA": "Right Middle Meningeal Artery (MMA)",
    "L-MMA": "Left Middle Meningeal Artery (MMA)",
}


def parse_itksnap_labelmap(txt: str) -> list[dict[str, Any]]:
    labels: list[dict[str, Any]] = []
    line_re = re.compile(
        r'^\s*(\d+)\s+(\d+)\s+(\d+)\s+(\d+)\s+([0-9.]+)\s+\d+\s+\d+\s+"([^"]+)"'
    )
    for raw_line in txt.splitlines():
        m = line_re.match(raw_line)
        if not m:
            continue
        idx = int(m.group(1))
        if idx == 0:
            continue
        r, g, b = int(m.group(2)), int(m.group(3)), int(m.group(4))
        code = m.group(6)
        # Boost very dark colors slightly so thin 1-voxel vessels stay visible on dark slices
        if max(r, g, b) < 95:
            r = min(255, r + 90)
            g = min(255, g + 90)
            b = min(255, b + 90)
        group = (
            "Intracranial Arteries (TA36)"
            if idx <= 36
            else ("Dural Sinuses & Deep Veins (CTA)" if idx <= 48 else "External Carotid Branches (MRA)")
        )
        labels.append(
            {
                "id": idx,
                "code": code,
                "name": f"{TB56_FULL_NAMES.get(code, code)} [{code}]",
                "group": group,
                "color": [r, g, b],
            }
        )
    return labels


def normalize_and_save_nifti(
    raw_gz_bytes: bytes,
    out_path: Path,
    *,
    is_label_mask: bool,
) -> dict[str, Any]:
    """Normalize NIfTI header (qform/sform sync, float64->float32, uint8 masks) without altering geometry."""
    out_path.parent.mkdir(parents=True, exist_ok=True)
    raw_nii = gzip.decompress(raw_gz_bytes)
    img = nib.Nifti1Image.from_bytes(raw_nii)
    hdr = img.header
    aff = img.affine.copy()

    qf = int(hdr["qform_code"])
    sf = int(hdr["sform_code"])
    sync_code = max(qf, sf, 1)

    arr = np.asarray(img.dataobj)
    orig_dtype = str(arr.dtype)

    if arr.ndim == 4 and arr.shape[3] == 1:
        arr = np.squeeze(arr, axis=3)
    elif arr.ndim != 3:
        raise ValueError(f"Unsupported non-3D NIfTI shape {arr.shape} for {out_path.name}")

    if is_label_mask:
        clean_arr = np.rint(np.clip(arr, 0, 255)).astype(np.uint8)
        new_hdr = nib.Nifti1Header()
        new_hdr.set_data_dtype(np.uint8)
        new_hdr["intent_code"] = 1002  # NIFTI_INTENT_LABEL
        new_hdr["cal_min"] = 0.0
        new_hdr["cal_max"] = 0.0
    else:
        if arr.dtype == np.float64:
            clean_arr = arr.astype(np.float32)
            target_dtype = np.float32
        elif arr.dtype in (np.int16, np.uint8, np.float32):
            clean_arr = arr
            target_dtype = arr.dtype
        else:
            clean_arr = arr.astype(np.float32)
            target_dtype = np.float32
        new_hdr = nib.Nifti1Header()
        new_hdr.set_data_dtype(target_dtype)
        new_hdr["intent_code"] = 0
        new_hdr["cal_min"] = 0.0
        new_hdr["cal_max"] = 0.0

    out_img = nib.Nifti1Image(clean_arr, aff, header=new_hdr)
    out_img.header.set_zooms(hdr.get_zooms()[:3])
    out_img.set_qform(aff, code=sync_code)
    out_img.set_sform(aff, code=sync_code)
    out_img.header["scl_slope"] = 1.0
    out_img.header["scl_inter"] = 0.0

    # Write deterministic fast-decompressing gzip (compresslevel=6)
    nii_bytes = out_img.to_bytes()
    with gzip.open(out_path, "wb", compresslevel=6) as gz:
        gz.write(nii_bytes)

    return inspect_nifti_file(out_path, is_label_mask=is_label_mask, orig_dtype=orig_dtype, orig_qform=qf, orig_sform=sf)


def inspect_nifti_file(
    path: Path,
    *,
    is_label_mask: bool,
    orig_dtype: str | None = None,
    orig_qform: int | None = None,
    orig_sform: int | None = None,
) -> dict[str, Any]:
    img = nib.load(str(path))
    hdr = img.header
    aff = img.affine
    arr = np.asarray(img.dataobj)
    axcodes = nib.aff2axcodes(aff)
    zooms = tuple(round(float(z), 4) for z in hdr.get_zooms()[:3])
    shape = tuple(int(d) for d in img.shape[:3])

    info: dict[str, Any] = {
        "path": str(path.relative_to(ROOT)).replace("\\", "/"),
        "url": "/" + str(path.relative_to(ROOT / "public")).replace("\\", "/"),
        "size_mb": round(path.stat().st_size / (1024 * 1024), 2),
        "shape": list(shape),
        "zooms": list(zooms),
        "dtype": str(arr.dtype),
        "orig_dtype": orig_dtype or str(arr.dtype),
        "axcodes": "".join(axcodes),
        "qform_code": int(hdr["qform_code"]),
        "sform_code": int(hdr["sform_code"]),
        "orig_qform_code": orig_qform if orig_qform is not None else int(hdr["qform_code"]),
        "orig_sform_code": orig_sform if orig_sform is not None else int(hdr["sform_code"]),
        "affine": np.round(aff, 4).tolist(),
    }

    if is_label_mask:
        nz = arr > 0
        vox_count = int(nz.sum())
        unique_ids = [int(x) for x in np.unique(arr) if x > 0]
        centroid_mm = (
            np.round(nib.affines.apply_affine(aff, np.argwhere(nz).mean(axis=0)), 1).tolist()
            if vox_count > 0
            else None
        )
        vol_ml = round(vox_count * float(np.prod(zooms)) / 1000.0, 2)
        # Per-label centroids for landmark syncing across paired modalities
        label_centroids: dict[str, list[float]] = {}
        for lid in unique_ids:
            pts = np.argwhere(arr == lid)
            if len(pts) > 0:
                label_centroids[str(lid)] = np.round(
                    nib.affines.apply_affine(aff, pts.mean(axis=0)), 1
                ).tolist()
        info.update(
            {
                "nonzero_voxels": vox_count,
                "volume_ml": vol_ml,
                "unique_ids": unique_ids,
                "centroid_mm": centroid_mm,
                "label_centroids": label_centroids,
            }
        )
    else:
        finite = arr[np.isfinite(arr)]
        pos = finite[finite > 0]
        sample = pos if len(pos) > 500 else finite
        if len(sample) > 0:
            p1, p10, p50, p98, p99, p995, p998 = np.percentile(
                sample, [1, 10, 50, 98, 99, 99.5, 99.8]
            )
        else:
            p1 = p10 = p50 = p98 = p99 = p995 = p998 = 0.0
        center_mm = np.round(
            nib.affines.apply_affine(aff, (np.array(shape) - 1) / 2.0), 1
        ).tolist()
        info.update(
            {
                "min": round(float(np.min(finite)), 6) if len(finite) else 0.0,
                "max": round(float(np.max(finite)), 6) if len(finite) else 1.0,
                "p1": round(float(p1), 6),
                "p10": round(float(p10), 6),
                "p50": round(float(p50), 6),
                "p98": round(float(p98), 6),
                "p99": round(float(p99), 6),
                "p995": round(float(p995), 6),
                "p998": round(float(p998), 6),
                "center_mm": center_mm,
            }
        )
    return info


def compute_wl_presets(modality: str, stats: dict[str, Any]) -> list[dict[str, Any]]:
    """Build sensible default & alternate Window/Level [cal_min, cal_max] presets per sequence."""
    if modality == "CT":
        return [
            {"id": "ct_brain", "label": "CT Brain (40/80)", "calMin": 0.0, "calMax": 80.0},
            {"id": "ct_stroke", "label": "Hyperacute Stroke (35/35)", "calMin": 17.5, "calMax": 52.5},
            {"id": "ct_subdural", "label": "Subdural (75/200)", "calMin": -25.0, "calMax": 175.0},
            {"id": "ct_bone", "label": "CT Bone / Wide", "calMin": -300.0, "calMax": 1350.0},
        ]
    if modality == "CTA":
        return [
            {"id": "cta_angio", "label": "CTA Angio (250/400)", "calMin": 50.0, "calMax": 450.0},
            {"id": "cta_mip", "label": "Dense Contrast (350/700)", "calMin": 0.0, "calMax": 700.0},
            {"id": "ct_brain", "label": "Parenchyma (40/80)", "calMin": 0.0, "calMax": 80.0},
            {"id": "ct_bone", "label": "CT Bone / Wide", "calMin": -300.0, "calMax": 1350.0},
        ]
    if modality == "MRA":
        lo = round(max(0.0, float(stats.get("p50", 40.0)) * 0.85), 1)
        hi = round(max(lo + 10.0, float(stats.get("p998", 500.0)) * 1.05), 1)
        soft_lo = round(max(0.0, float(stats.get("p10", 10.0)) * 0.5), 1)
        soft_hi = round(max(soft_lo + 10.0, float(stats.get("p99", 350.0))), 1)
        return [
            {"id": "mra_tof", "label": "TOF Vessels", "calMin": lo, "calMax": hi},
            {"id": "mra_tissue", "label": "TOF + Parenchyma", "calMin": soft_lo, "calMax": soft_hi},
        ]
    if modality == "DWI":
        hi = round(max(10.0, float(stats.get("p995", 800.0)) * 1.08), 1)
        wide_hi = round(max(10.0, float(stats.get("p998", 1100.0)) * 1.25), 1)
        return [
            {"id": "dwi_stroke", "label": "DWI b1000 Stroke", "calMin": 0.0, "calMax": hi},
            {"id": "dwi_wide", "label": "DWI Wide", "calMin": 0.0, "calMax": wide_hi},
        ]
    if modality == "ADC":
        p98 = float(stats.get("p98", 2.5))
        if p98 < 0.05:
            # Units: raw mm^2/s (normal brain ~0.00075-0.0009, infarct core <0.00055)
            return [
                {"id": "adc_quant", "label": "ADC Map (0.00015–0.0024)", "calMin": 0.00015, "calMax": 0.0024},
                {"id": "adc_core", "label": "Core Contrast (0.00025–0.0015)", "calMin": 0.00025, "calMax": 0.0015},
            ]
        if p98 <= 15.0:
            # Units: 10^-3 mm^2/s (normal brain ~0.75-0.9, infarct core <0.55)
            return [
                {"id": "adc_quant", "label": "ADC Map (0.15–2.4)", "calMin": 0.15, "calMax": 2.4},
                {"id": "adc_core", "label": "Core Contrast (0.25–1.5)", "calMin": 0.25, "calMax": 1.5},
            ]
        # Units: 10^-6 mm^2/s
        return [
            {"id": "adc_quant", "label": "ADC Map (150–2400)", "calMin": 150.0, "calMax": 2400.0},
            {"id": "adc_core", "label": "Core Contrast (250–1500)", "calMin": 250.0, "calMax": 1500.0},
        ]
    if modality == "T2":
        lo = round(float(stats.get("p1", 0.0)), 1)
        hi = round(max(lo + 1.0, float(stats.get("p995", 300.0))), 1)
        wide_hi = round(max(hi + 1.0, float(stats.get("max", hi)) * 0.95), 1)
        return [
            {"id": "t2_std", "label": "T2 Structural", "calMin": lo, "calMax": hi},
            {"id": "t2_wide", "label": "T2 Wide", "calMin": lo, "calMax": wide_hi},
        ]
    if modality == "FLAIR":
        lo = round(float(stats.get("p1", 0.0)), 1)
        hi = round(max(lo + 1.0, float(stats.get("p995", 300.0))), 1)
        wide_hi = round(max(hi + 1.0, float(stats.get("p98", hi)) * 1.35), 1)
        return [
            {"id": "flair_std", "label": "FLAIR Standard", "calMin": lo, "calMax": hi},
            {"id": "flair_lesion", "label": "FLAIR Wide", "calMin": lo, "calMax": wide_hi},
        ]
    # T1 fallback
    lo = round(float(stats.get("p1", 0.0)), 1)
    hi = round(max(lo + 1.0, float(stats.get("p995", 8000.0))), 1)
    return [{"id": "t1_std", "label": "T1 Structural", "calMin": lo, "calMax": hi}]


def validate_space_group(case_id: str, space_id: str, items: list[tuple[str, dict[str, Any]]]) -> dict[str, Any]:
    """Assert that every volume/mask in `space_id` shares exact voxel grid, orientation, and affine."""
    if not items:
        raise ValueError(f"{case_id}/{space_id}: empty space group")
    ref_name, ref = items[0]
    ref_shape = ref["shape"]
    ref_ax = ref["axcodes"]
    ref_aff = np.array(ref["affine"], dtype=float)

    for name, cur in items[1:]:
        if cur["shape"] != ref_shape:
            raise AssertionError(
                f"[ALIGNMENT FAIL] {case_id} ({space_id}): {name} shape {cur['shape']} != {ref_name} {ref_shape}"
            )
        if cur["axcodes"] != ref_ax:
            raise AssertionError(
                f"[ALIGNMENT FAIL] {case_id} ({space_id}): {name} axcodes {cur['axcodes']} != {ref_name} {ref_ax}"
            )
        cur_aff = np.array(cur["affine"], dtype=float)
        if not np.allclose(cur_aff, ref_aff, atol=1e-2):
            raise AssertionError(
                f"[ALIGNMENT FAIL] {case_id} ({space_id}): {name} affine mismatch vs {ref_name}:\n"
                f"  {cur_aff}\n  vs\n  {ref_aff}"
            )

    print(
        f"  [PASS] {case_id} space='{space_id}': {len(items)} volumes aligned "
        f"(shape={tuple(ref_shape)}, zooms={tuple(ref['zooms'])}, orientation={ref_ax}+)"
    )
    return {
        "spaceId": space_id,
        "dimensions": ref_shape,
        "voxelSizeMm": ref["zooms"],
        "orientation": f"{ref_ax}+",
        "volumeCount": len(items),
    }


def download_url_bytes(url: str) -> bytes:
    req = urllib.request.Request(url, headers={"User-Agent": "NeuroAtlas-Prep/1.0"})
    with urllib.request.urlopen(req, timeout=120) as resp:
        return resp.read()


def fetch_topbrain_data(local_zip: Path | None) -> None:
    print("\n=== Fetching TopBrain Subjects (Zenodo 25041249) ===")
    if local_zip and local_zip.exists():
        print(f"Using local TopBrain zip: {local_zip}")
        zf: Any = zipfile.ZipFile(local_zip, "r")
    else:
        from remotezip import RemoteZip

        print(f"Opening remote zip via HTTP Range (selective extraction): {TOPBRAIN_ZIP_URL}")
        zf = RemoteZip(TOPBRAIN_ZIP_URL)

    try:
        lbl_txt = zf.read(
            f"{TOPBRAIN_PREFIX}/labelmap/itksnap_labelmap_txt/labelmap_topbrain_tb56.txt"
        ).decode("utf-8", "replace")
        tb56_labels = parse_itksnap_labelmap(lbl_txt)
        CASES_DIR.mkdir(parents=True, exist_ok=True)
        TB56_LABELS_PATH.write_text(
            json.dumps(
                {
                    "dataset": "TopBrain TB56 Whole-Brain Vessel Anatomy",
                    "source": TOPBRAIN_ZENODO_RECORD,
                    "count": len(tb56_labels),
                    "labels": tb56_labels,
                },
                indent=2,
            ),
            encoding="utf-8",
        )
        print(f"  Saved 56-class label lookup table -> {TB56_LABELS_PATH.relative_to(ROOT)} ({len(tb56_labels)} classes)")

        for spec in TOPBRAIN_SUBJECTS:
            cid = spec["case_id"]
            pid = spec["pat_id"]
            cdir = CASES_DIR / cid
            cdir.mkdir(parents=True, exist_ok=True)

            files_map = [
                (f"{TOPBRAIN_PREFIX}/imagesTr_topbrain/topcow_ct_{pid}_0000.nii.gz", cdir / "cta.nii.gz", False),
                (f"{TOPBRAIN_PREFIX}/imagesTr_topbrain/topcow_mr_{pid}_0000.nii.gz", cdir / "mra.nii.gz", False),
                (f"{TOPBRAIN_PREFIX}/labelsTr_TB56/topcow_ct_{pid}.nii.gz", cdir / "tb56_cta_mask.nii.gz", True),
                (f"{TOPBRAIN_PREFIX}/labelsTr_TB56/topcow_mr_{pid}.nii.gz", cdir / "tb56_mra_mask.nii.gz", True),
            ]
            for arc_name, dst_path, is_mask in files_map:
                if dst_path.exists() and dst_path.stat().st_size > 1024:
                    print(f"  [cached] {dst_path.relative_to(ROOT)} ({dst_path.stat().st_size/1e6:.2f} MB)")
                    continue
                print(f"  Downloading {arc_name.split('/')[-1]} -> {dst_path.relative_to(ROOT)} ...")
                raw_bytes = zf.read(arc_name)
                normalize_and_save_nifti(raw_bytes, dst_path, is_label_mask=is_mask)

            ct_sten = json.loads(zf.read(f"{TOPBRAIN_PREFIX}/stenosis/topcow_ct_{pid}.json").decode("utf-8"))
            mr_sten = json.loads(zf.read(f"{TOPBRAIN_PREFIX}/stenosis/topcow_mr_{pid}.json").decode("utf-8"))
            (cdir / "stenosis_meta.json").write_text(
                json.dumps({"cta": ct_sten, "mra": mr_sten}, indent=2),
                encoding="utf-8",
            )
    finally:
        zf.close()


def parse_single_row_csv(txt: str) -> dict[str, str]:
    rows = list(csv.DictReader(io.StringIO(txt.strip())))
    return rows[0] if rows else {}


def fetch_isles24_data(local_dir: Path | None) -> None:
    print("\n=== Fetching ISLES'24 Acute Stroke Subjects (Zenodo 16748089 / BIDS derivatives) ===")
    for spec in ISLES24_SUBJECTS:
        cid = spec["case_id"]
        sub = spec["sub_id"]
        cdir = CASES_DIR / cid
        cdir.mkdir(parents=True, exist_ok=True)

        rel_files = [
            (f"raw_data/{sub}/ses-01/{sub}_ses-01_ncct.nii.gz", cdir / "ct.nii.gz", False),
            (f"derivatives/{sub}/ses-01/{sub}_ses-01_space-ncct_cta.nii.gz", cdir / "cta.nii.gz", False),
            (f"derivatives/{sub}/ses-02/{sub}_ses-02_space-ncct_dwi.nii.gz", cdir / "dwi.nii.gz", False),
            (f"derivatives/{sub}/ses-02/{sub}_ses-02_space-ncct_adc.nii.gz", cdir / "adc.nii.gz", False),
            (f"derivatives/{sub}/ses-02/{sub}_ses-02_space-ncct_lesion-msk.nii.gz", cdir / "infarct_mask.nii.gz", True),
            (f"derivatives/{sub}/ses-01/{sub}_ses-01_space-ncct_lvo-msk.nii.gz", cdir / "lvo_mask.nii.gz", True),
            (f"derivatives/{sub}/ses-01/{sub}_ses-01_space-ncct_cow-msk.nii.gz", cdir / "cow_mask.nii.gz", True),
        ]

        for rel_src, dst_path, is_mask in rel_files:
            if dst_path.exists() and dst_path.stat().st_size > 1024:
                print(f"  [cached] {dst_path.relative_to(ROOT)} ({dst_path.stat().st_size/1e6:.2f} MB)")
                continue
            if local_dir and (local_dir / rel_src).exists():
                raw_bytes = (local_dir / rel_src).read_bytes()
            else:
                url = f"{ISLES24_MIRROR_RAW}/{rel_src}"
                print(f"  Downloading {rel_src.split('/')[-1]} -> {dst_path.relative_to(ROOT)} ...")
                raw_bytes = download_url_bytes(url)
            normalize_and_save_nifti(raw_bytes, dst_path, is_label_mask=is_mask)

        # Fetch clinical baseline/outcome CSV metadata if not cached
        pheno_path = cdir / "phenotype_meta.json"
        if not pheno_path.exists():
            baseline: dict[str, str] = {}
            outcome: dict[str, str] = {}
            for rel_csv, target in [
                (f"phenotype/{sub}/ses-01/{sub}_ses-01_demographic_baseline.csv", "base"),
                (f"phenotype/{sub}/ses-02/{sub}_ses-02_outcome.csv", "out"),
            ]:
                try:
                    if local_dir and (local_dir / rel_csv).exists():
                        csv_txt = (local_dir / rel_csv).read_text(encoding="utf-8")
                    else:
                        csv_txt = download_url_bytes(f"{ISLES24_MIRROR_RAW}/{rel_csv}").decode("utf-8", "replace")
                    parsed = parse_single_row_csv(csv_txt)
                    if target == "base":
                        baseline = parsed
                    else:
                        outcome = parsed
                except Exception:
                    pass
            pheno_path.write_text(
                json.dumps({"baseline": baseline, "outcome": outcome}, indent=2),
                encoding="utf-8",
            )


def fetch_openneuro_data() -> None:
    print("\n=== Fetching OpenNeuro CC0 Starter Cases (ds000244 IBC & ds004889 SOOP) ===")
    for spec in [*OPENNEURO_NORMAL_SUBJECTS, *OPENNEURO_SOOP_SUBJECTS]:
        cid = spec["case_id"]
        cdir = CASES_DIR / cid
        cdir.mkdir(parents=True, exist_ok=True)
        for mod_key, (s3_key, local_name) in spec["s3_files"].items():
            dst_path = cdir / local_name
            if dst_path.exists() and dst_path.stat().st_size > 512:
                print(f"  [cached] {dst_path.relative_to(ROOT)} ({dst_path.stat().st_size/1e6:.2f} MB)")
                continue
            url = f"{OPENNEURO_S3_BASE}/{s3_key}"
            print(f"  Downloading {s3_key} -> {dst_path.relative_to(ROOT)} ...")
            raw_bytes = download_url_bytes(url)
            normalize_and_save_nifti(raw_bytes, dst_path, is_label_mask=(mod_key == "MASK"))


def format_stenosis_notes(sten_list: list[dict[str, Any]], aff: list[list[float]]) -> list[dict[str, Any]]:
    aff_np = np.array(aff, dtype=float)
    out: list[dict[str, Any]] = []
    for st in sten_list:
        loc_vox = st.get("location")
        mm = (
            np.round(nib.affines.apply_affine(aff_np, loc_vox), 1).tolist()
            if isinstance(loc_vox, list) and len(loc_vox) == 3
            else None
        )
        vessel = st.get("vessel", "Vessel")
        grade = st.get("grade", "stenosis")
        dn = st.get("d_normal")
        ds = st.get("d_stenosis")
        detail = f"{vessel}: {grade}"
        if dn is not None and ds is not None and float(dn) > 0:
            pct = round((float(dn) - float(ds)) / float(dn) * 100)
            detail += f" ({pct}% narrowing, {ds}/{dn} mm)"
        out.append(
            {
                "vessel": vessel,
                "grade": grade,
                "label": detail,
                "voxel": loc_vox,
                "mm": mm,
            }
        )
    return out


def build_and_validate_manifest() -> dict[str, Any]:
    print("\n=== Validating Headers, Orientations & Voxel-Space Alignments ===")

    # 1. Verify Row 0: MNI152 Reference Atlas
    mni_t1 = inspect_nifti_file(ROOT / "public" / "data" / "MNI152_T1_1mm_brain.nii.gz", is_label_mask=False)
    mni_ct = inspect_nifti_file(ROOT / "public" / "data" / "MNI152_CT_182.nii.gz", is_label_mask=False)
    mni_mra = inspect_nifti_file(
        ROOT / "public" / "data" / "vascular" / "MNI152_Vascular_MRA_182.nii.gz", is_label_mask=False
    )
    mni_space = validate_space_group(
        "mni152-reference",
        "mni152",
        [("T1", mni_t1), ("CT", mni_ct), ("MRA_Atlas", mni_mra)],
    )

    cases: list[dict[str, Any]] = [
        {
            "id": "mni152-reference",
            "subjectCode": "MNI152-1mm",
            "title": "MNI152 Reference Atlas",
            "dataset": "MNI152 / JHU / Rorden / Mouches",
            "isMniReference": True,
            "availability": {
                "CT": True,
                "CTA": False,
                "MRA": True,
                "T1": True,
                "T2": False,
                "FLAIR": False,
                "DWI": False,
                "ADC": False,
            },
            "defaultModality": "T1",
            "defaultCrosshairMm": [-38.0, -12.0, 16.0],
            "coordinateSpaceLabel": "MNI152 (LAS, 1 mm)",
            "defaceBadge": None,
            "alignmentSummary": (
                "All 7 stereotaxic templates & atlases share exact 182×218×182 1 mm LAS MNI152 space "
                "(qform=4, sform=4)."
            ),
            "pathologyNotes": (
                "Healthy stereotaxic reference · JHU arterial territories (4 major / 30 sub), "
                "watershed border zones, TOF-MRA probability tree & Circle of Willis clot dropper"
            ),
            "clinicalDetails": [
                "T1 template: FSL MNI152_T1_1mm_brain (ICBM152 nonlinear asymmetric)",
                "CT template: Rorden et al. (2012) stroke-age CT in true Hounsfield Units",
                "Vascular MRA: Mouches & Forkert (2019) multi-center TOF-MRA arterial probability atlas",
                "Teaching overlays: JHU 2023 arterial territories, 3 mm watershed border zones & Harvard-Oxford structures",
            ],
            "attribution": "FSL MNI152 · JHU Arterial Atlas (CC BY-SA 4.0) · Rorden Clinical (BSD) · Mouches MRA (CC0)",
            "license": "Mixed (FSL Non-Commercial · CC BY-SA 4.0 · BSD-2-Clause · CC0)",
            "commercialOk": False,
            "isNormal": True,
            "spaces": [mni_space],
            "sequences": {
                "T1": {
                    "modality": "T1",
                    "label": "MRI (T1)",
                    "url": "/data/MNI152_T1_1mm_brain.nii.gz",
                    "spaceId": "mni152",
                    "unit": "arb",
                    "description": "FSL MNI152_T1_1mm_brain · 182×218×182 · LAS",
                    "presets": [
                        {"id": "t1_mni", "label": "MNI152 T1 (3000–8000)", "calMin": 3000.0, "calMax": 8000.0},
                        {"id": "t1_bright", "label": "High Contrast (3500–7200)", "calMin": 3500.0, "calMax": 7200.0},
                    ],
                },
                "CT": {
                    "modality": "CT",
                    "label": "CT",
                    "url": "/data/MNI152_CT_182.nii.gz",
                    "spaceId": "mni152",
                    "unit": "HU",
                    "description": "Rorden et al. (2012) scct_unsmooth · 182×218×182 · LAS",
                    "presets": compute_wl_presets("CT", mni_ct),
                },
            },
            "nativeMasks": [],
            "landmarks": [
                {"label": "Left MCA (Sylvian)", "mm": [-38.0, -12.0, 16.0]},
                {"label": "Circle of Willis / Basilar Tip", "mm": [0.0, -6.0, -16.0]},
            ],
        }
    ]

    # 2. Validate TopBrain Subjects
    for spec in TOPBRAIN_SUBJECTS:
        cid = spec["case_id"]
        pid = spec["pat_id"]
        cdir = CASES_DIR / cid
        cta_p = cdir / "cta.nii.gz"
        mra_p = cdir / "mra.nii.gz"
        cta_m_p = cdir / "tb56_cta_mask.nii.gz"
        mra_m_p = cdir / "tb56_mra_mask.nii.gz"

        if not (cta_p.exists() and mra_p.exists() and cta_m_p.exists() and mra_m_p.exists()):
            print(f"  [SKIP - files not downloaded locally] {cid}")
            continue

        cta_info = inspect_nifti_file(cta_p, is_label_mask=False)
        cta_mask_info = inspect_nifti_file(cta_m_p, is_label_mask=True)
        mra_info = inspect_nifti_file(mra_p, is_label_mask=False)
        mra_mask_info = inspect_nifti_file(mra_m_p, is_label_mask=True)

        sp_cta = validate_space_group(
            cid, "cta_native", [("CTA", cta_info), ("TB56_CTA_Mask", cta_mask_info)]
        )
        sp_mra = validate_space_group(
            cid, "mra_native", [("MRA", mra_info), ("TB56_MRA_Mask", mra_mask_info)]
        )

        same_cross_grid = (
            cta_info["shape"] == mra_info["shape"]
            and np.allclose(cta_info["affine"], mra_info["affine"], atol=1e-2)
        )
        if not same_cross_grid:
            print(
                f"  [ALIGNMENT GUARDRAIL] {cid}: CTA ({tuple(cta_info['shape'])}, {cta_info['axcodes']}+) and "
                f"TOF-MRA ({tuple(mra_info['shape'])}, {mra_info['axcodes']}+) have separate native scanner grids; "
                f"isolated into 'cta_native' and 'mra_native' with paired TB56 masks."
            )

        sten_meta = (
            json.loads((cdir / "stenosis_meta.json").read_text(encoding="utf-8"))
            if (cdir / "stenosis_meta.json").exists()
            else {"cta": {}, "mra": {}}
        )
        cta_findings = format_stenosis_notes(sten_meta.get("cta", {}).get("stenoses", []), cta_info["affine"])
        mra_findings = format_stenosis_notes(sten_meta.get("mra", {}).get("stenoses", []), mra_info["affine"])

        landmarks: list[dict[str, Any]] = []
        for fn in cta_findings:
            if fn["mm"]:
                landmarks.append({"label": f"CTA · {fn['label']}", "mm": fn["mm"], "spaceId": "cta_native"})
        for fn in mra_findings:
            if fn["mm"]:
                landmarks.append({"label": f"MRA · {fn['label']}", "mm": fn["mm"], "spaceId": "mra_native"})

        # Default crosshair: primary stenosis site if present, else Basilar Tip (label 1) or mask centroid
        default_cta_mm = (
            cta_findings[0]["mm"]
            if cta_findings and cta_findings[0]["mm"]
            else cta_mask_info["label_centroids"].get("1")
            or cta_mask_info["centroid_mm"]
            or cta_info["center_mm"]
        )
        default_mra_mm = (
            mra_findings[0]["mm"]
            if mra_findings and mra_findings[0]["mm"]
            else mra_mask_info["label_centroids"].get("1")
            or mra_mask_info["centroid_mm"]
            or mra_info["center_mm"]
        )

        details = [
            f"CTA native grid: {'×'.join(map(str, cta_info['shape']))} ({'×'.join(f'{z:.2f}' for z in cta_info['zooms'])} mm, {cta_info['axcodes']}+), {len(cta_mask_info['unique_ids'])} annotated TB56 vessel classes",
            f"TOF-MRA native grid: {'×'.join(map(str, mra_info['shape']))} ({'×'.join(f'{z:.2f}' for z in mra_info['zooms'])} mm, {mra_info['axcodes']}+), {len(mra_mask_info['unique_ids'])} annotated TB56 vessel classes",
        ]
        if cta_findings:
            details.append("CTA stenosis/occlusion sites: " + "; ".join(f["label"] for f in cta_findings))
        if mra_findings:
            details.append("TOF-MRA stenosis/occlusion sites: " + "; ".join(f["label"] for f in mra_findings))
        if not cta_findings and not mra_findings:
            details.append("Stenosis screening: 0 stenoses/occlusions across 24 major vessels of interest")

        cases.append(
            {
                "id": cid,
                "subjectCode": f"topcow-{pid}",
                "title": spec["title"],
                "dataset": "TopBrain (Dec 2026)",
                "isMniReference": False,
                "availability": {
                    "CT": False,
                    "CTA": True,
                    "MRA": True,
                    "T1": False,
                    "T2": False,
                    "FLAIR": False,
                    "DWI": False,
                    "ADC": False,
                },
                "defaultModality": "CTA",
                "defaultCrosshairMm": default_cta_mm,
                "defaultCrosshairBySpace": {
                    "cta_native": default_cta_mm,
                    "mra_native": default_mra_mm,
                },
                "coordinateSpaceLabel": "Native Scanner (LPS+)",
                "defaceBadge": "Anonymized & Slab-Cropped Angiogram — Superior/inferior FOV cuts are scan boundaries, not pathology.",
                "alignmentSummary": (
                    "CTA and TOF-MRA are in native patient LPS+ scanner spaces (not cross-registered); "
                    "each sequence automatically loads its exact voxel-matched 56-class TB56 vessel mask."
                ),
                "pathologyNotes": spec["pathology_summary"],
                "clinicalDetails": details,
                "attribution": "TopBrain / TopCoW Challenge (Yang et al., 2026 · Zenodo 25041249 · Non-commercial with attribution)",
                "license": "OpenData Swiss (Non-Commercial with Attribution)",
                "commercialOk": False,
                "isNormal": cid == "topbrain-025",
                "spaces": [sp_cta, sp_mra],
                "sequences": {
                    "CTA": {
                        "modality": "CTA",
                        "label": "CTA",
                        "url": cta_info["url"],
                        "spaceId": "cta_native",
                        "unit": "HU",
                        "description": (
                            f"TopBrain CTA ({'×'.join(map(str, cta_info['shape']))}, "
                            f"{'×'.join(f'{z:.2f}' for z in cta_info['zooms'])} mm, {cta_info['axcodes']}+)"
                        ),
                        "presets": compute_wl_presets("CTA", cta_info),
                    },
                    "MRA": {
                        "modality": "MRA",
                        "label": "TOF-MRA",
                        "url": mra_info["url"],
                        "spaceId": "mra_native",
                        "unit": "arb",
                        "description": (
                            f"TopBrain TOF-MRA ({'×'.join(map(str, mra_info['shape']))}, "
                            f"{'×'.join(f'{z:.2f}' for z in mra_info['zooms'])} mm, {mra_info['axcodes']}+)"
                        ),
                        "presets": compute_wl_presets("MRA", mra_info),
                    },
                },
                "nativeMasks": [
                    {
                        "id": "tb56_cta",
                        "name": "56-Class Whole-Brain Vessels (TB56 · CTA)",
                        "badge": f"{len(cta_mask_info['unique_ids'])} vessels",
                        "description": "Arteries (1–36) + Dural Sinuses & Deep Cerebral Veins (37–48) in native CTA space.",
                        "url": cta_mask_info["url"],
                        "spaceId": "cta_native",
                        "kind": "discrete_lut",
                        "labelSet": "topbrain_tb56",
                        "defaultVisible": True,
                        "defaultOpacity": 0.82,
                        "labelCentroids": cta_mask_info["label_centroids"],
                    },
                    {
                        "id": "tb56_mra",
                        "name": "56-Class Whole-Brain Vessels (TB56 · TOF-MRA)",
                        "badge": f"{len(mra_mask_info['unique_ids'])} vessels",
                        "description": "Arteries (1–36) + External Carotid / MMA / STA Branches (49–56) in native MRA space.",
                        "url": mra_mask_info["url"],
                        "spaceId": "mra_native",
                        "kind": "discrete_lut",
                        "labelSet": "topbrain_tb56",
                        "defaultVisible": True,
                        "defaultOpacity": 0.82,
                        "labelCentroids": mra_mask_info["label_centroids"],
                    },
                ],
                "landmarks": landmarks,
            }
        )

    # 3. Validate ISLES'24 Subjects
    for spec in ISLES24_SUBJECTS:
        cid = spec["case_id"]
        sub = spec["sub_id"]
        cdir = CASES_DIR / cid
        ct_p = cdir / "ct.nii.gz"
        cta_p = cdir / "cta.nii.gz"
        dwi_p = cdir / "dwi.nii.gz"
        adc_p = cdir / "adc.nii.gz"
        les_p = cdir / "infarct_mask.nii.gz"
        lvo_p = cdir / "lvo_mask.nii.gz"
        cow_p = cdir / "cow_mask.nii.gz"

        if not (ct_p.exists() and cta_p.exists() and dwi_p.exists() and adc_p.exists() and les_p.exists()):
            print(f"  [SKIP - files not downloaded locally] {cid}")
            continue

        ct_info = inspect_nifti_file(ct_p, is_label_mask=False)
        cta_info = inspect_nifti_file(cta_p, is_label_mask=False)
        dwi_info = inspect_nifti_file(dwi_p, is_label_mask=False)
        adc_info = inspect_nifti_file(adc_p, is_label_mask=False)
        les_info = inspect_nifti_file(les_p, is_label_mask=True)

        group_items: list[tuple[str, dict[str, Any]]] = [
            ("NCCT", ct_info),
            ("space-ncct_CTA", cta_info),
            ("space-ncct_DWI", dwi_info),
            ("space-ncct_ADC", adc_info),
            ("space-ncct_lesion-msk", les_info),
        ]

        lvo_info = inspect_nifti_file(lvo_p, is_label_mask=True) if lvo_p.exists() else None
        cow_info = inspect_nifti_file(cow_p, is_label_mask=True) if cow_p.exists() else None
        if lvo_info:
            group_items.append(("space-ncct_lvo-msk", lvo_info))
        if cow_info:
            group_items.append(("space-ncct_cow-msk", cow_info))

        sp_ncct = validate_space_group(cid, "ncct", group_items)

        pheno = (
            json.loads((cdir / "phenotype_meta.json").read_text(encoding="utf-8"))
            if (cdir / "phenotype_meta.json").exists()
            else {"baseline": {}, "outcome": {}}
        )
        base_csv = pheno.get("baseline", {})
        out_csv = pheno.get("outcome", {})

        age = base_csv.get("Age", "")
        sex = base_csv.get("Sex", "")
        nihss_adm = base_csv.get("NIHSS at admission", "")
        tici = out_csv.get("TICI postinterventional", "")
        nihss_24 = out_csv.get("NIHSS 24h", "")

        clin_bits: list[str] = []
        if age and sex:
            try:
                clin_bits.append(f"{int(float(age))}y {sex}")
            except ValueError:
                pass
        if nihss_adm:
            clin_bits.append(f"Admission NIHSS {nihss_adm}")
        if tici:
            clin_bits.append(f"TICI {tici}")
        if nihss_24:
            clin_bits.append(f"24h NIHSS {nihss_24}")

        clin_suffix = f" ({', '.join(clin_bits)})" if clin_bits else ""
        pathology_notes = (
            f"{spec['base_pathology']} · {les_info['volume_ml']:.1f} mL follow-up DWI lesion{clin_suffix}"
        )

        default_mm = les_info["centroid_mm"] or ct_info["center_mm"]
        landmarks = []
        if les_info["centroid_mm"]:
            landmarks.append(
                {
                    "label": f"Infarct Core ({les_info['volume_ml']:.1f} mL)",
                    "mm": les_info["centroid_mm"],
                    "spaceId": "ncct",
                }
            )
        if lvo_info and lvo_info["nonzero_voxels"] > 0 and lvo_info["centroid_mm"]:
            landmarks.append(
                {
                    "label": "Acute LVO Clot Site (CTA)",
                    "mm": lvo_info["centroid_mm"],
                    "spaceId": "ncct",
                }
            )

        native_masks: list[dict[str, Any]] = [
            {
                "id": "infarct_lesion",
                "name": "Follow-up Infarct Mask (DWI Lesion)",
                "badge": f"{les_info['volume_ml']:.1f} mL",
                "description": "Sub-acute ischemic infarct core segmented on follow-up MRI, co-registered to NCCT.",
                "url": les_info["url"],
                "spaceId": "ncct",
                "kind": "binary",
                "color": [239, 68, 68],
                "defaultVisible": True,
                "defaultOpacity": 0.55,
            }
        ]
        if lvo_info and lvo_info["nonzero_voxels"] > 0:
            native_masks.append(
                {
                    "id": "lvo_clot",
                    "name": "Acute LVO Thrombus Site (CTA)",
                    "badge": f"{lvo_info['nonzero_voxels']} vox",
                    "description": "Large-vessel occlusion thrombus annotation on admission CTA (space-ncct).",
                    "url": lvo_info["url"],
                    "spaceId": "ncct",
                    "kind": "binary",
                    "color": [250, 204, 21],
                    "defaultVisible": True,
                    "defaultOpacity": 0.92,
                }
            )
        if cow_info and cow_info["nonzero_voxels"] > 0:
            native_masks.append(
                {
                    "id": "isles_cow",
                    "name": "Circle of Willis Vessels (CTA Auto-Seg)",
                    "badge": f"{len(cow_info['unique_ids'])} vessels",
                    "description": "Automated Circle of Willis arterial segmentation over admission CTA (space-ncct).",
                    "url": cow_info["url"],
                    "spaceId": "ncct",
                    "kind": "discrete_lut",
                    "labelSet": "isles_cow",
                    "defaultVisible": False,
                    "defaultOpacity": 0.78,
                    "labelCentroids": cow_info["label_centroids"],
                }
            )

        details = [
            f"Co-registered NCCT grid: {'×'.join(map(str, ct_info['shape']))} ({'×'.join(f'{z:.2f}' for z in ct_info['zooms'])} mm, {ct_info['axcodes']}+)",
            f"Follow-up infarct volume: {les_info['volume_ml']:.1f} mL ({les_info['nonzero_voxels']:,} voxels)",
        ]
        if clin_bits:
            details.append("Clinical course: " + " · ".join(clin_bits))
        details.append("Session 1 (Acute): NCCT + CTA + LVO clot mask · Session 2 (Follow-up): DWI + ADC + final lesion mask")

        cases.append(
            {
                "id": cid,
                "subjectCode": sub,
                "title": spec["title"],
                "dataset": "ISLES'24",
                "isMniReference": False,
                "availability": {
                    "CT": True,
                    "CTA": True,
                    "MRA": False,
                    "T1": False,
                    "T2": False,
                    "FLAIR": False,
                    "DWI": True,
                    "ADC": True,
                },
                "defaultModality": "DWI",
                "defaultCrosshairMm": default_mm,
                "coordinateSpaceLabel": "Native NCCT (LAS)",
                "defaceBadge": "Defaced & Slab-Cropped Clinical Scan — Facial/calvarial cuts reflect de-identification & CT slab FOV, not pathology.",
                "alignmentSummary": (
                    "Admission NCCT, CTA, follow-up DWI/ADC, and lesion/LVO masks are verified in "
                    f"identical linearly co-registered NCCT voxel space ({'×'.join(map(str, ct_info['shape']))}, {ct_info['axcodes']}+)."
                ),
                "pathologyNotes": pathology_notes,
                "clinicalDetails": details,
                "attribution": "ISLES'24 Challenge Dataset (Riedel et al. / de la Rosa et al., 2024 · Zenodo 16748089 · CC BY-NC-SA 4.0)",
                "license": "CC BY-NC-SA 4.0",
                "commercialOk": False,
                "isNormal": False,
                "spaces": [sp_ncct],
                "sequences": {
                    "CT": {
                        "modality": "CT",
                        "label": "NCCT",
                        "url": ct_info["url"],
                        "spaceId": "ncct",
                        "unit": "HU",
                        "description": f"Admission Non-Contrast CT ({'×'.join(map(str, ct_info['shape']))}, {ct_info['axcodes']}+)",
                        "presets": compute_wl_presets("CT", ct_info),
                    },
                    "CTA": {
                        "modality": "CTA",
                        "label": "CTA",
                        "url": cta_info["url"],
                        "spaceId": "ncct",
                        "unit": "HU",
                        "description": f"Admission CTA co-registered to NCCT ({'×'.join(map(str, cta_info['shape']))}, {cta_info['axcodes']}+)",
                        "presets": compute_wl_presets("CTA", cta_info),
                    },
                    "DWI": {
                        "modality": "DWI",
                        "label": "DWI",
                        "url": dwi_info["url"],
                        "spaceId": "ncct",
                        "unit": "arb",
                        "description": f"Follow-up Diffusion MRI (DWI) co-registered to NCCT ({ct_info['axcodes']}+)",
                        "presets": compute_wl_presets("DWI", dwi_info),
                    },
                    "ADC": {
                        "modality": "ADC",
                        "label": "ADC",
                        "url": adc_info["url"],
                        "spaceId": "ncct",
                        "unit": (
                            "mm²/s"
                            if float(adc_info.get("p98", 2.5)) < 0.05
                            else ("10⁻³ mm²/s" if float(adc_info.get("p98", 2.5)) <= 15.0 else "10⁻⁶ mm²/s")
                        ),
                        "description": f"Follow-up Apparent Diffusion Coefficient (ADC) co-registered to NCCT ({ct_info['axcodes']}+)",
                        "presets": compute_wl_presets("ADC", adc_info),
                    },
                },
                "nativeMasks": native_masks,
                "landmarks": landmarks,
            }
        )

    # 4. Validate OpenNeuro Normal Structural MRI Cases (CC0)
    for spec in OPENNEURO_NORMAL_SUBJECTS:
        cid = spec["case_id"]
        cdir = CASES_DIR / cid
        t1_p = cdir / "t1.nii.gz"
        t2_p = cdir / "t2.nii.gz"
        flair_p = cdir / "flair.nii.gz"

        if not (t1_p.exists() and t2_p.exists() and flair_p.exists()):
            print(f"  [SKIP - files not downloaded locally] {cid}")
            continue

        t1_info = inspect_nifti_file(t1_p, is_label_mask=False)
        t2_info = inspect_nifti_file(t2_p, is_label_mask=False)
        flair_info = inspect_nifti_file(flair_p, is_label_mask=False)

        sp_t1 = validate_space_group(cid, "t1_native", [("T1", t1_info)])
        sp_t2 = validate_space_group(cid, "t2_native", [("T2", t2_info)])
        sp_flair = validate_space_group(cid, "flair_native", [("FLAIR", flair_info)])

        cases.append(
            {
                "id": cid,
                "subjectCode": spec["subject_code"],
                "title": spec["title"],
                "dataset": spec["dataset"],
                "isMniReference": False,
                "availability": {
                    "CT": False,
                    "CTA": False,
                    "MRA": False,
                    "T1": True,
                    "T2": True,
                    "FLAIR": True,
                    "DWI": False,
                    "ADC": False,
                },
                "defaultModality": "T1",
                "defaultCrosshairMm": t1_info["center_mm"],
                "defaultCrosshairBySpace": {
                    "t1_native": t1_info["center_mm"],
                    "t2_native": t2_info["center_mm"],
                    "flair_native": flair_info["center_mm"],
                },
                "coordinateSpaceLabel": f"Native Scanner ({t1_info['axcodes']}+)",
                "defaceBadge": "Anonymized Healthy Research Scan — Native multi-sequence MRI; sequences are not cross-registered.",
                "alignmentSummary": (
                    "T1w, T2w SPACE, and 3D FLAIR are kept in their own verified native scanner grids "
                    "(t1_native, t2_native, flair_native) with zero resampling distortion."
                ),
                "pathologyNotes": spec["pathology_summary"],
                "clinicalDetails": [
                    f"T1w native grid: {'×'.join(map(str, t1_info['shape']))} ({'×'.join(f'{z:.2f}' for z in t1_info['zooms'])} mm, {t1_info['axcodes']}+)",
                    f"T2w native grid: {'×'.join(map(str, t2_info['shape']))} ({'×'.join(f'{z:.2f}' for z in t2_info['zooms'])} mm, {t2_info['axcodes']}+)",
                    f"FLAIR native grid: {'×'.join(map(str, flair_info['shape']))} ({'×'.join(f'{z:.2f}' for z in flair_info['zooms'])} mm, {flair_info['axcodes']}+)",
                    "Healthy control volunteer — ideal for Blind Quiz Mode normal vs. stroke comparisons",
                ],
                "attribution": "Individual Brain Charting (Pinho et al., OpenNeuro ds000244 · CC0 1.0)",
                "license": "CC0 1.0",
                "commercialOk": True,
                "isNormal": True,
                "spaces": [sp_t1, sp_t2, sp_flair],
                "sequences": {
                    "T1": {
                        "modality": "T1",
                        "label": "T1w",
                        "url": t1_info["url"],
                        "spaceId": "t1_native",
                        "unit": "arb",
                        "description": f"IBC T1w ({'×'.join(map(str, t1_info['shape']))}, {t1_info['axcodes']}+)",
                        "presets": compute_wl_presets("T1", t1_info),
                    },
                    "T2": {
                        "modality": "T2",
                        "label": "T2w",
                        "url": t2_info["url"],
                        "spaceId": "t2_native",
                        "unit": "arb",
                        "description": f"IBC T2w SPACE ({'×'.join(map(str, t2_info['shape']))}, {t2_info['axcodes']}+)",
                        "presets": compute_wl_presets("T2", t2_info),
                    },
                    "FLAIR": {
                        "modality": "FLAIR",
                        "label": "FLAIR",
                        "url": flair_info["url"],
                        "spaceId": "flair_native",
                        "unit": "arb",
                        "description": f"IBC 3D FLAIR ({'×'.join(map(str, flair_info['shape']))}, {flair_info['axcodes']}+)",
                        "presets": compute_wl_presets("FLAIR", flair_info),
                    },
                },
                "nativeMasks": [],
                "landmarks": [],
            }
        )

    # 5. Validate OpenNeuro SOOP (ds004889) Acute Stroke MRI Cases (CC0)
    for spec in OPENNEURO_SOOP_SUBJECTS:
        cid = spec["case_id"]
        cdir = CASES_DIR / cid
        t1_p = cdir / "t1.nii.gz"
        flair_p = cdir / "flair.nii.gz"
        dwi_p = cdir / "dwi.nii.gz"
        adc_p = cdir / "adc.nii.gz"
        les_p = cdir / "infarct_mask.nii.gz"

        if not (t1_p.exists() and flair_p.exists() and dwi_p.exists() and adc_p.exists() and les_p.exists()):
            print(f"  [SKIP - files not downloaded locally] {cid}")
            continue

        t1_info = inspect_nifti_file(t1_p, is_label_mask=False)
        flair_info = inspect_nifti_file(flair_p, is_label_mask=False)
        dwi_info = inspect_nifti_file(dwi_p, is_label_mask=False)
        adc_info = inspect_nifti_file(adc_p, is_label_mask=False)
        les_info = inspect_nifti_file(les_p, is_label_mask=True)

        sp_dwi = validate_space_group(
            cid,
            "dwi_native",
            [("DWI_Trace", dwi_info), ("ADC", adc_info), ("Acute_Lesion_Mask", les_info)],
        )
        sp_t1 = validate_space_group(cid, "t1_native", [("T1", t1_info)])
        sp_flair = validate_space_group(cid, "flair_native", [("FLAIR", flair_info)])

        adc_unit = (
            "mm²/s"
            if float(adc_info.get("p98", 2.5)) < 0.05
            else ("10⁻³ mm²/s" if float(adc_info.get("p98", 2.5)) <= 15.0 else "10⁻⁶ mm²/s")
        )
        default_dwi_mm = les_info["centroid_mm"] or dwi_info["center_mm"]
        pathology_notes = (
            f"{spec['base_pathology']} · {les_info['volume_ml']:.1f} mL acute DWI lesion"
        )

        landmarks: list[dict[str, Any]] = []
        if les_info["centroid_mm"]:
            landmarks.append(
                {
                    "label": f"Acute Infarct Core ({les_info['volume_ml']:.1f} mL)",
                    "mm": les_info["centroid_mm"],
                    "spaceId": "dwi_native",
                }
            )

        cases.append(
            {
                "id": cid,
                "subjectCode": spec["subject_code"],
                "title": spec["title"],
                "dataset": spec["dataset"],
                "isMniReference": False,
                "availability": {
                    "CT": False,
                    "CTA": False,
                    "MRA": False,
                    "T1": True,
                    "T2": False,
                    "FLAIR": True,
                    "DWI": True,
                    "ADC": True,
                },
                "defaultModality": "DWI",
                "defaultCrosshairMm": default_dwi_mm,
                "defaultCrosshairBySpace": {
                    "dwi_native": default_dwi_mm,
                    "t1_native": t1_info["center_mm"],
                    "flair_native": flair_info["center_mm"],
                },
                "coordinateSpaceLabel": "Native DWI (LAS+) / Anat (RAS+)",
                "defaceBadge": "Anonymized Acute Stroke MRI — DWI/ADC share exact native grid; T1w/FLAIR are in separate native spaces.",
                "alignmentSummary": (
                    f"DWI Trace, ADC, and acute lesion mask share exact native {dwi_info['axcodes']}+ grid "
                    f"({'×'.join(map(str, dwi_info['shape']))}). T1w and FLAIR are isolated into t1_native and flair_native."
                ),
                "pathologyNotes": pathology_notes,
                "clinicalDetails": [
                    spec["clinical_summary"],
                    f"Acute DWI infarct volume: {les_info['volume_ml']:.1f} mL ({les_info['nonzero_voxels']:,} voxels)",
                    f"DWI/ADC native grid: {'×'.join(map(str, dwi_info['shape']))} ({'×'.join(f'{z:.2f}' for z in dwi_info['zooms'])} mm, {dwi_info['axcodes']}+), ADC units {adc_unit}",
                    f"T1w grid: {'×'.join(map(str, t1_info['shape']))} ({t1_info['axcodes']}+) · FLAIR grid: {'×'.join(map(str, flair_info['shape']))} ({flair_info['axcodes']}+)",
                ],
                "attribution": "Stroke Outcome Optimization Project / SOOP (Rorden, Absher & Newman-Norlund · OpenNeuro ds004889 · CC0 1.0)",
                "license": "CC0 1.0",
                "commercialOk": True,
                "isNormal": False,
                "spaces": [sp_dwi, sp_t1, sp_flair],
                "sequences": {
                    "DWI": {
                        "modality": "DWI",
                        "label": "DWI",
                        "url": dwi_info["url"],
                        "spaceId": "dwi_native",
                        "unit": "arb",
                        "description": f"SOOP DWI Trace ({'×'.join(map(str, dwi_info['shape']))}, {dwi_info['axcodes']}+)",
                        "presets": compute_wl_presets("DWI", dwi_info),
                    },
                    "ADC": {
                        "modality": "ADC",
                        "label": "ADC",
                        "url": adc_info["url"],
                        "spaceId": "dwi_native",
                        "unit": adc_unit,
                        "description": f"SOOP ADC ({'×'.join(map(str, adc_info['shape']))}, {dwi_info['axcodes']}+, {adc_unit})",
                        "presets": compute_wl_presets("ADC", adc_info),
                    },
                    "T1": {
                        "modality": "T1",
                        "label": "T1w",
                        "url": t1_info["url"],
                        "spaceId": "t1_native",
                        "unit": "arb",
                        "description": f"SOOP T1w ({'×'.join(map(str, t1_info['shape']))}, {t1_info['axcodes']}+)",
                        "presets": compute_wl_presets("T1", t1_info),
                    },
                    "FLAIR": {
                        "modality": "FLAIR",
                        "label": "FLAIR",
                        "url": flair_info["url"],
                        "spaceId": "flair_native",
                        "unit": "arb",
                        "description": f"SOOP FLAIR ({'×'.join(map(str, flair_info['shape']))}, {flair_info['axcodes']}+)",
                        "presets": compute_wl_presets("FLAIR", flair_info),
                    },
                },
                "nativeMasks": [
                    {
                        "id": "infarct_lesion",
                        "name": "Acute Infarct Mask (DWI Trace)",
                        "badge": f"{les_info['volume_ml']:.1f} mL",
                        "description": "Manual acute ischemic lesion mask drawn in native DWI Trace space.",
                        "url": les_info["url"],
                        "spaceId": "dwi_native",
                        "kind": "binary",
                        "color": [239, 68, 68],
                        "defaultVisible": True,
                        "defaultOpacity": 0.55,
                    }
                ],
                "landmarks": landmarks,
            }
        )

    manifest = {
        "version": "3.1.0",
        "maxRealSubjects": 8,
        "attributions": [
            {
                "dataset": "TopBrain / TopCoW",
                "url": TOPBRAIN_ZENODO_RECORD,
                "license": "OpenData Swiss — Non-commercial use permitted with mandatory source attribution (Yang et al., 2026)",
            },
            {
                "dataset": "ISLES'24",
                "url": ISLES24_ZENODO_RECORD,
                "license": "CC BY-NC-SA 4.0 — Longitudinal Multimodal Acute Ischemic Stroke Dataset (Riedel et al. / de la Rosa et al., 2024)",
            },
            {
                "dataset": "OpenNeuro IBC (ds000244)",
                "url": OPENNEURO_IBC_URL,
                "license": "CC0 1.0 Public Domain Dedication — Individual Brain Charting (Pinho et al.)",
            },
            {
                "dataset": "OpenNeuro SOOP (ds004889)",
                "url": OPENNEURO_SOOP_URL,
                "license": "CC0 1.0 Public Domain Dedication — Stroke Outcome Optimization Project (Rorden, Absher & Newman-Norlund)",
            },
        ],
        "islesCowLabels": ISLES_COW_LABELS,
        "cases": cases,
    }

    CASES_DIR.mkdir(parents=True, exist_ok=True)
    MANIFEST_PATH.write_text(json.dumps(manifest, indent=2), encoding="utf-8")
    print(f"\n[OK] Wrote validated manifest with {len(cases)} cases -> {MANIFEST_PATH.relative_to(ROOT)}")
    return manifest


def main() -> None:
    parser = argparse.ArgumentParser(description="Prepare and validate NeuroAtlas multi-subject cases.")
    parser.add_argument(
        "--fetch",
        action="store_true",
        help="Selectively download the 5 curated TopBrain & ISLES'24 subjects (without fetching full multi-GB archives).",
    )
    parser.add_argument(
        "--validate-only",
        action="store_true",
        help="Validate existing local NIfTI headers/alignments and regenerate cases.json without downloading.",
    )
    parser.add_argument(
        "--local-topbrain-zip",
        type=Path,
        default=None,
        help="Optional path to a locally downloaded TopBrain_Data_Release_TB56_Stenosis_121026.zip.",
    )
    parser.add_argument(
        "--local-isles-dir",
        type=Path,
        default=None,
        help="Optional path to a locally extracted ISLES'24 train directory containing raw_data/ and derivatives/.",
    )
    args = parser.parse_args()

    if args.fetch and not args.validate_only:
        fetch_topbrain_data(args.local_topbrain_zip)
        fetch_isles24_data(args.local_isles_dir)
        fetch_openneuro_data()

    build_and_validate_manifest()


if __name__ == "__main__":
    main()
