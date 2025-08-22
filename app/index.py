import json
import numpy as np
import faiss
from .storage import embeddings_path, umap_path, faiss_path, read_chunks

def build_faiss_index(dsid: str):
    embs = np.load(embeddings_path(dsid))
    if embs.ndim != 2:
        raise ValueError("Embeddings array invalid")
    d = embs.shape[1]
    index = faiss.IndexFlatIP(d)
    # embeddings already normalized during encode; normalize again to be safe
    faiss.normalize_L2(embs)
    index.add(embs.astype(np.float32))
    faiss.write_index(index, str(faiss_path(dsid)))
    return {"dim": d, "count": int(index.ntotal)}

def _load_index(dsid: str):
    return faiss.read_index(str(faiss_path(dsid)))

def query_faiss(dsid: str, query: str, top_k: int = 10):
    from .embeddings import get_model
    model = get_model()
    q = model.encode([query], convert_to_numpy=True, normalize_embeddings=True).astype(np.float32)
    index = _load_index(dsid)
    D, I = index.search(q, top_k)
    I = I[0].tolist(); D = D[0].tolist()
    chunks = read_chunks(dsid)
    out = []
    for rank, (i, score) in enumerate(zip(I, D), start=1):
        if i < 0 or i >= len(chunks): 
            continue
        out.append({
            "rank": rank,
            "pid": chunks[i]["pid"],
            "score": float(score),
            "text": chunks[i]["text"][:240],
            "source": chunks[i].get("source","")
        })
    return out

def load_graph_payload(dsid: str):
    coords = np.load(umap_path(dsid))
    chunks = read_chunks(dsid)
    if coords.shape[0] != len(chunks):
        raise ValueError("Coords/chunks length mismatch—rebuild dataset.")
    nodes = []
    for i, c in enumerate(chunks):
        x, y, z = coords[i]
        label = (c["text"][:80] + "…") if len(c["text"]) > 80 else c["text"]
        nodes.append({
            "pid": c["pid"],
            "x": float(x), "y": float(y), "z": float(z),
            "label": label,
            "source": c.get("source","")
        })
    return {"nodes": nodes}
