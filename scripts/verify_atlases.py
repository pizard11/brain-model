"""Inspect NIfTI headers, unique label counts, LUT alignment, and MNI coordinate sampling."""

import json
import os
import nibabel as nib
import numpy as np

ATLAS_FILES = [
    "public/data/MNI152_T1_1mm_brain.nii.gz",
    "public/data/MNI152_CT_182.nii.gz",
    "public/data/ArterialAtlas_level2_182.nii.gz",
    "public/data/ArterialAtlas_182.nii.gz",
    "public/data/HarvardOxford_maxprob_182.nii.gz",
    "public/data/BorderZone_182.nii.gz",
    "public/data/vascular/MNI152_Vascular_MRA_182.nii.gz",
]

EXPECTED_SHAPE = (182, 218, 182)
EXPECTED_AFFINE = np.array(
    [
        [-1.0, 0.0, 0.0, 90.0],
        [0.0, 1.0, 0.0, -126.0],
        [0.0, 0.0, 1.0, -72.0],
        [0.0, 0.0, 0.0, 1.0],
    ]
)

with open("public/data/atlases.json", encoding="utf-8") as f:
    META = json.load(f)

MAJOR_NAMES = {item["id"]: item for item in META["arterialMajor"]}
SUB_NAMES = {item["id"]: item for item in META["arterialSub"]}
BORDER_NAMES = {
    1: "Left ACA-MCA cortical border zone",
    2: "Right ACA-MCA cortical border zone",
    3: "Left MCA-PCA cortical border zone",
    4: "Right MCA-PCA cortical border zone",
    5: "Left internal MCA-LS border zone",
    6: "Right internal MCA-LS border zone",
    7: "Left cerebellar SCA-PICA/AICA border zone",
    8: "Right cerebellar SCA-PICA/AICA border zone",
}

print("=== NIFTI FILE INSPECTION ===")
loaded = {}
for path in ATLAS_FILES:
    if not os.path.exists(path):
        print(f"\n[MISSING] {path}")
        continue
    img = nib.load(path)
    data = np.asarray(img.dataobj)
    hdr = img.header
    loaded[path] = (img, data)
    print(f"\n--- {path} ({os.path.getsize(path):,} bytes) ---")
    print(f"  shape={img.shape}, dtype={data.dtype}, zooms={tuple(float(z) for z in hdr.get_zooms())}")
    print(
        f"  scl_slope={hdr['scl_slope']}, scl_inter={hdr['scl_inter']}, "
        f"cal_min={hdr['cal_min']}, cal_max={hdr['cal_max']}, intent_code={int(hdr['intent_code'])}"
    )
    print(f"  qform_code={int(hdr['qform_code'])}, sform_code={int(hdr['sform_code'])}, axcodes={nib.aff2axcodes(img.affine)}")
    print(f"  affine={np.round(img.affine, 3).tolist()}")

    size_bytes = os.path.getsize(path)
    assert size_bytes < 100 * 1024 * 1024, f"{path} exceeds 100 MB limit!"
    assert img.shape == EXPECTED_SHAPE, f"{path} shape {img.shape} != {EXPECTED_SHAPE}"
    assert np.allclose(img.affine, EXPECTED_AFFINE), f"{path} affine mismatch!"
    assert nib.aff2axcodes(img.affine) == ("L", "A", "S"), f"{path} axcodes mismatch!"
    assert int(hdr["qform_code"]) == 4 and int(hdr["sform_code"]) == 4, f"{path} qform/sform != 4!"

    if "MNI152_T1" in path or "MNI152_CT" in path or "Vascular_MRA" in path:
        print(f"  min={float(np.min(data))}, max={float(np.max(data))}, nonzero={int((data > 0).sum())}")
        if "MNI152_CT" in path and "public/data/MNI152_T1_1mm_brain.nii.gz" in loaded:
            t1_mask = loaded["public/data/MNI152_T1_1mm_brain.nii.gz"][1] > 0
            in_soft = float(np.mean((data[t1_mask] >= -10) & (data[t1_mask] <= 90)))
            print(f"  CT inside T1 brain mask [-10,90] HU: {in_soft*100:.2f}%, air corner={float(np.median(data[:15,:15,:15])):.1f} HU")
            assert in_soft > 0.90, "CT brain alignment check failed!"
        if "Vascular_MRA" in path:
            l_cnt = int((data[91:, :, :] >= 15).sum())
            r_cnt = int((data[:90, :, :] >= 15).sum())
            print(f"  Vascular >=15% L/R voxels: L={l_cnt:,}, R={r_cnt:,} (ratio={l_cnt / max(r_cnt, 1):.3f})")
            assert l_cnt > 1000 and r_cnt > 1000, "Vascular L/R voxel count check failed!"
        continue

    unique, counts = np.unique(data, return_counts=True)
    print(f"  n_unique={len(unique)}, min={int(unique.min())}, max={int(unique.max())}")
    if len(unique) <= 40:
        print("  counts:", {int(k): int(v) for k, v in zip(unique, counts)})

    # Centroids for arterial and border-zone files
    if "ArterialAtlas_level2" in path or "ArterialAtlas_182" in path or "BorderZone" in path:
        aff = img.affine
        label_map = (
            MAJOR_NAMES
            if "level2" in path
            else (SUB_NAMES if "ArterialAtlas_182" in path else BORDER_NAMES)
        )
        print("  Label centroids (MNI mm):")
        for lbl in unique:
            lbl_i = int(lbl)
            if lbl_i == 0:
                continue
            idx = np.argwhere(data == lbl_i)
            mm = nib.affines.apply_affine(aff, idx.mean(axis=0))
            if isinstance(label_map.get(lbl_i), dict):
                code = label_map[lbl_i]["code"]
                hemi = label_map[lbl_i]["hemisphere"]
                hemi_ok = (hemi == "L" and mm[0] < 0) or (hemi == "R" and mm[0] > 0)
                status = "OK" if hemi_ok else "H-MISMATCH!"
                print(
                    f"    id={lbl_i:2d} {code:6s} ({hemi}) n={len(idx):6d} "
                    f"MNI=({mm[0]:6.1f}, {mm[1]:6.1f}, {mm[2]:6.1f}) [{status}]"
                )
            else:
                name = label_map.get(lbl_i, "?")
                print(
                    f"    id={lbl_i:2d} {name:42s} n={len(idx):6d} "
                    f"MNI=({mm[0]:6.1f}, {mm[1]:6.1f}, {mm[2]:6.1f})"
                )

print("\n=== ARTERIAL ATLAS LABEL TABLE (ALL NON-EMPTY LINES) ===")
txt_path = "public/data/ArterialAtlasLables.txt"
with open(txt_path, encoding="utf-8", errors="replace") as f:
    for lineno, line in enumerate(f, start=1):
        stripped = line.strip()
        if stripped:
            print(f"  L{lineno:02d}: {stripped}")

print("\n=== MNI COORDINATE SPOT-CHECKS (8 REGIONS) ===")
l2_path = "public/data/ArterialAtlas_level2_182.nii.gz"
l1_path = "public/data/ArterialAtlas_182.nii.gz"
if l2_path in loaded and l1_path in loaded:
    l2_img, l2_data = loaded[l2_path]
    l1_img, l1_data = loaded[l1_path]
    inv_aff = np.linalg.inv(l2_img.affine)
    probes = [
        ("Left ACA", (-8, 28, 34), 1),
        ("Right ACA", (8, 28, 34), 2),
        ("Left MCA", (-44, -12, 16), 3),
        ("Right MCA", (44, -12, 16), 4),
        ("Left PCA", (-16, -76, 6), 5),
        ("Right PCA", (16, -76, 6), 6),
        ("Left VB", (-20, -64, -40), 7),
        ("Right VB", (20, -64, -40), 8),
    ]
    all_ok = True
    for desc, mm, expected_l2 in probes:
        vox = np.round(nib.affines.apply_affine(inv_aff, mm)).astype(int)
        l2_val = int(l2_data[vox[0], vox[1], vox[2]])
        l1_val = int(l1_data[vox[0], vox[1], vox[2]])
        l2_code = MAJOR_NAMES.get(l2_val, {}).get("code", "NONE")
        l1_code = SUB_NAMES.get(l1_val, {}).get("code", "NONE")
        ok = l2_val == expected_l2
        all_ok = all_ok and ok
        print(
            f"  {desc:10s} mm={str(mm):16s} -> vox={tuple(int(x) for x in vox)} "
            f"L2={l2_val}({l2_code}) L1={l1_val}({l1_code}) [{'PASS' if ok else 'FAIL'}]"
        )
    if not all_ok:
        raise SystemExit(1)
