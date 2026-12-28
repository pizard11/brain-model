# NeuroAtlas Viewer

Local 3D + 2D neuroanatomy and stroke-imaging viewer built with Vite, TypeScript, and NiiVue.

> For educational use only — not for clinical diagnosis.

## What's Inside

- **Case picker** — pick between the MNI152 reference atlas and 8 real de-identified native-space cases: TopBrain CTA/MRA (non-commercial), ISLES'24 acute stroke (non-commercial), and `CC0 1.0` OpenNeuro IBC normal MRI (`T1`/`T2`/`FLAIR`) + OpenNeuro SOOP acute stroke (`DWI`/`ADC`/`T1`/`FLAIR`). Each entry carries `license`, `commercialOk`, and `isNormal` metadata (`isNormal` is omitted during Blind Quiz Mode). Volumes load lazily when selected.
- **MNI152 teaching mode** — switch between T1 MRI and CT, toggle arterial territories, border zones, vascular MRA, and Harvard-Oxford labels, and drop clots on a Circle of Willis schematic.
- **Native-space cases** — inspect real patient scans with their own vessel/infarct masks. MNI152 overlays turn off automatically so nothing is misregistered.
- **Controls** — left-click/drag to move crosshair, right-click/drag on a 2D slice for Window/Level, scroll to slice, drag 3D to rotate, `R` to reset, `Esc` to go back.

## Quick Start

```powershell
npm install
npm run dev
```

Open `http://localhost:5173`.

## Case Data Setup

Raw subject scans in `public/data/cases/*/` are git-ignored. To download and validate all 8 real subjects (5 TopBrain/ISLES'24 + 3 `CC0` OpenNeuro, ~350 MB total):

```powershell
uv run --with nibabel --with numpy --with remotezip python scripts/prepare_cases.py --fetch
```

See [public/data/cases/README.md](public/data/cases/README.md) for using locally downloaded archives.

## Checks

```powershell
npm run build
node scripts/verify_graph.ts
node scripts/verify_neuroboi_bridge.ts
uv run --with nibabel --with numpy python scripts/verify_atlases.py
uv run --with nibabel --with numpy python scripts/prepare_cases.py --validate-only
```

## Sources & Licenses

Full citations, URLs, and licenses are in [DATA_SOURCES.md](DATA_SOURCES.md).
