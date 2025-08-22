# Embedding 3D Visualizer — Skeleton

This is the minimal bootable skeleton. It serves a dark-themed 3D scene at `/ui`.
Subsequent steps will add: datasets, PDF upload, local embeddings, FAISS, UMAP, search, and highlighting.

## Local (venv)
```bash
bash scripts/dev_venv.sh
# open http://localhost:8000/ui
```

## Docker

```bash
docker build -t embed-3d:dev .
docker run --rm -p 8000:8000 -v "$(pwd)/data:/app/data" embed-3d:dev
# open http://localhost:8000/ui
