import json
import numpy as np
import faiss
from typing import Dict, List
from .storage import embeddings_path, clusters_path, read_chunks

def compute_kmeans(dsid: str, k: int) -> Dict:
    """
    Compute K-means over embeddings via FAISS and persist assignments aligned to chunk order.
    Returns: {"k": k, "assignments": [{"pid":..., "cluster": int}, ...]}
    """
    if k < 2:
        raise ValueError("k must be >= 2")
    embs = np.load(embeddings_path(dsid)).astype(np.float32)
    if embs.ndim != 2 or embs.shape[0] == 0:
        raise ValueError("Embeddings not found or empty. Build first.")
    faiss.normalize_L2(embs)
    d = embs.shape[1]
    km = faiss.Kmeans(d=d, k=k, niter=20, verbose=False)
    km.train(embs)
    D, I = km.index.search(embs, 1)  # nearest centroid id
    I = I.reshape(-1)
    chunks = read_chunks(dsid)
    if len(chunks) != len(I):
        raise ValueError("Cluster/embedding size mismatch. Rebuild first.")
    result = [{"pid": chunks[i]["pid"], "cluster": int(I[i])} for i in range(len(chunks))]
    # persist
    clusters_path(dsid).write_text(json.dumps({"k": int(k), "assignments": result}, indent=2), encoding="utf-8")
    return {"k": int(k), "assignments": result}

def load_clusters(dsid: str) -> Dict:
    p = clusters_path(dsid)
    if not p.exists():
        raise FileNotFoundError("No clusters found. Compute clusters first.")
    obj = json.loads(p.read_text(encoding="utf-8"))
    return obj
