# YOLO Dataset Splitter

YOLO Dataset Splitter is a local macOS web app for creating reproducible train/validation/test dataset versions. It uses the browser File System Access API; images and labels are never uploaded.

## Start

Requirements: macOS, Node.js 20+, and Chrome or Edge.

```bash
git clone https://github.com/anuragpareek016/yolo-dataset-splitter.git
cd yolo-dataset-splitter
npm install
npm run dev -- --host 127.0.0.1 --port 5174
```

Open <http://127.0.0.1:5174/>. You can also double-click **Open YOLO Dataset Splitter.command** in Finder.

## Workflow

1. Choose the source folder, usually `data/annotated_master`, and optionally choose a separate `data/real_final_test` holdout folder.
2. Choose the exact output folder where `train/`, `valid/`, `test/`, and the report files should be written.
3. Review image/label validation findings. Missing labels, malformed YOLO rows, invalid classes, out-of-bounds boxes, and exact duplicate images are surfaced before export.
4. Configure 70/20/10 percentages, the fixed seed, and optional parent-folder or filename-prefix grouping.
5. Preview assignments, then start export. Files are written directly into the selected output folder; no `v001` or other version subfolder is created. If the folder is non-empty, the app asks for explicit confirmation before replacing generated files with the same names.

Each export contains `train/`, `valid/`, `test/`, `data.yaml`, `split_report.json`, and `split_manifest.csv`. Source files are copied, never moved or deleted.

## Data leakage and holdouts

Grouping keeps related frames together so a truck, video, or loading session does not leak across splits. The optional holdout folder is protected from all normal splits; matching filenames in the source are excluded and reported.

## Tests

```bash
npm test
npm run build
```

The tests cover YOLO parsing, invalid rows, percentage validation, deterministic seeds, group integrity, and version overwrite protection. The UI performs a local scan and writes a JSON report plus a CSV manifest for each export.
