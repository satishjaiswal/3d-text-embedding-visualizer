import os
import numpy as np
from sentence_transformers import SentenceTransformer
from umap import UMAP
from .storage import read_chunks, embeddings_path, umap_path

MODEL_NAME = os.getenv("EMBEDDING_MODEL", "sentence-transformers/all-MiniLM-L6-v2")
_model = None

def get_model():
    global _model
    if _model is None:
        _model = SentenceTransformer(MODEL_NAME)
    return _model

def build_embeddings_and_coords(dsid: str):
    chunks = read_chunks(dsid)
    texts = [c["text"] for c in chunks]
    if not texts:
        return {"embeddings": 0, "coords": 0}
    model = get_model()
    embs = model.encode(texts, convert_to_numpy=True, show_progress_bar=True, normalize_embeddings=True)
    embs = embs.astype(np.float32)
    np.save(embeddings_path(dsid), embs)
    reducer = UMAP(n_components=3, n_neighbors=15, min_dist=0.05, metric="cosine", random_state=42)
    coords = reducer.fit_transform(embs)
    coords = coords.astype(np.float32)
    np.save(umap_path(dsid), coords)
    return {"embeddings": int(embs.shape[0]), "coords": int(coords.shape[0])}
