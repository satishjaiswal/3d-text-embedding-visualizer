import os
from fastapi import FastAPI, HTTPException, UploadFile, File, Query
from fastapi.staticfiles import StaticFiles
from starlette.middleware.wsgi import WSGIMiddleware
from flask import Flask as FlaskApp, render_template_string
from pydantic import BaseModel
from typing import List
import uvicorn, os, time
from fastapi.responses import FileResponse, JSONResponse

from .storage import (
    create_dataset, list_datasets, delete_dataset, dataset_exists,
    append_text, read_chunks, remove_points, remove_artifacts,
    files_dir, file_path, remove_chunks_by_file
)
from .ingest import save_pdf_and_extract_text
from .embeddings import build_embeddings_and_coords
from .index import build_faiss_index, query_faiss, load_graph_payload
from .cluster import compute_kmeans, load_clusters

# FastAPI app
app = FastAPI(title="Embedding 3D Visualizer", version="0.1.0")

# Serve /static
BASE_DIR = os.path.dirname(os.path.dirname(__file__))
STATIC_DIR = os.path.join(BASE_DIR, "static")
app.mount("/static", StaticFiles(directory=STATIC_DIR), name="static")

# Flask UI at /ui
flask_app = FlaskApp(__name__, static_folder=None)
INDEX_HTML_PATH = os.path.join(STATIC_DIR, "index.html")
with open(INDEX_HTML_PATH, "r", encoding="utf-8") as f:
    INDEX_HTML = f.read()

@flask_app.route("/")
def index():
    return render_template_string(INDEX_HTML)

app.mount("/ui", WSGIMiddleware(flask_app))

# Root route to serve the main HTML
@app.get("/")
def root():
    return FileResponse(INDEX_HTML_PATH, media_type="text/html")

# ----- Pydantic models -----
class CreateDatasetReq(BaseModel):
    name: str
class AddTextReq(BaseModel):
    text: str
class QueryReq(BaseModel):
    query: str
    top_k: int = 10
class DeletePointsReq(BaseModel):
    pids: List[str]
class ClusterReq(BaseModel):
    k: int = 8
class ReingestReq(BaseModel):
    filename: str
    purge_existing: bool = True
    max_chars: int = 600
    overlap: int = 80

# ----- Dataset CRUD -----
@app.post("/api/datasets")
def api_create_dataset(body: CreateDatasetReq):
    return create_dataset(body.name.strip())

@app.get("/api/datasets")
def api_list_datasets():
    return list_datasets()

@app.delete("/api/datasets/{dsid}")
def api_delete_dataset(dsid: str):
    if not dataset_exists(dsid):
        raise HTTPException(404, "Dataset not found")
    delete_dataset(dsid)
    return {"ok": True}

# ----- Text ingestion -----
@app.post("/api/datasets/{dsid}/add_text")
def api_add_text(dsid: str, body: AddTextReq):
    if not dataset_exists(dsid):
        raise HTTPException(404, "Dataset not found")
    append_text(dsid, body.text, source="manual")
    return {"ok": True}

@app.post("/api/datasets/{dsid}/upload_pdf")
async def api_upload_pdf(dsid: str, file: UploadFile = File(...)):
    if not dataset_exists(dsid):
        raise HTTPException(404, "Dataset not found")
    if not file.filename.lower().endswith(".pdf"):
        raise HTTPException(400, "Only PDF files are accepted")
    info = await save_pdf_and_extract_text(dsid, file)
    return {"ok": True, "file": info}

@app.get("/api/datasets/{dsid}/stats")
def api_dataset_stats(dsid: str):
    if not dataset_exists(dsid):
        raise HTTPException(404, "Dataset not found")
    chunks = read_chunks(dsid)
    return {"chunks": len(chunks)}

# ----- Build (embeddings + UMAP + FAISS) -----
@app.post("/api/datasets/{dsid}/build")
def api_build(dsid: str):
    if not dataset_exists(dsid):
        raise HTTPException(404, "Dataset not found")
    res1 = build_embeddings_and_coords(dsid)
    if (res1 or {}).get("embeddings", 0) == 0:
        raise HTTPException(400, "No chunks to embed; add text or upload a PDF first.")
    res2 = build_faiss_index(dsid)
    return {"ok": True, "emb": res1, "index": res2}

# ----- Graph payload (3D nodes) -----
@app.get("/api/datasets/{dsid}/graph")
def api_graph(dsid: str):
    if not dataset_exists(dsid):
        raise HTTPException(404, "Dataset not found")
    try:
        return load_graph_payload(dsid)
    except FileNotFoundError:
        raise HTTPException(400, "No graph artifacts found—build the dataset first.")
    except ValueError as e:
        raise HTTPException(400, str(e))

# ----- Semantic query -----
@app.post("/api/datasets/{dsid}/query")
def api_query(dsid: str, body: QueryReq):
    if not dataset_exists(dsid):
        raise HTTPException(404, "Dataset not found")
    try:
        return {"matches": query_faiss(dsid, body.query, body.top_k)}
    except FileNotFoundError:
        raise HTTPException(400, "No index found—build the dataset first.")

# ----- Point deletion (by pids) -----
@app.delete("/api/datasets/{dsid}/points")
def api_delete_points(dsid: str, body: DeletePointsReq):
    if not dataset_exists(dsid):
        raise HTTPException(404, "Dataset not found")
    removed, remaining = remove_points(dsid, body.pids or [])
    return {"ok": True, "removed": removed, "remaining": remaining, "artifacts_cleared": True}

# ----- Clear artifacts (keep chunks) -----
@app.delete("/api/datasets/{dsid}/artifacts")
def api_clear_artifacts(dsid: str):
    if not dataset_exists(dsid):
        raise HTTPException(404, "Dataset not found")
    res = remove_artifacts(dsid)
    return {"ok": True, "removed": res}

# ----- Clustering -----
@app.post("/api/datasets/{dsid}/cluster")
def api_cluster(dsid: str, body: ClusterReq):
    if not dataset_exists(dsid):
        raise HTTPException(404, "Dataset not found")
    try:
        return compute_kmeans(dsid, body.k)
    except FileNotFoundError:
        raise HTTPException(400, "No embeddings—build first.")
    except ValueError as e:
        raise HTTPException(400, str(e))

@app.get("/api/datasets/{dsid}/clusters")
def api_get_clusters(dsid: str):
    if not dataset_exists(dsid):
        raise HTTPException(404, "Dataset not found")
    try:
        return load_clusters(dsid)
    except FileNotFoundError as e:
        raise HTTPException(404, str(e))

# ----- Files: list, download, re-ingest, purge chunks by file -----
@app.get("/api/datasets/{dsid}/files")
def api_list_files(dsid: str):
    if not dataset_exists(dsid):
        raise HTTPException(404, "Dataset not found")
    import pdfplumber
    out = []
    d = files_dir(dsid)
    if d.exists():
        for p in sorted(d.iterdir(), key=lambda x: x.name.lower()):
            if p.suffix.lower() != ".pdf": 
                continue
            size = p.stat().st_size
            mtime = p.stat().st_mtime
            pages = 0
            try:
                with pdfplumber.open(str(p)) as pdf:
                    pages = len(pdf.pages)
            except Exception:
                pages = 0
            out.append({"filename": p.name, "size_bytes": size, "pages": pages, "modified": mtime})
    return {"files": out}

@app.get("/api/datasets/{dsid}/files/{filename}")
def api_download_file(dsid: str, filename: str):
    if not dataset_exists(dsid):
        raise HTTPException(404, "Dataset not found")
    fp = file_path(dsid, filename)
    if not fp.exists():
        raise HTTPException(404, "File not found")
    return FileResponse(path=str(fp), filename=fp.name, media_type="application/pdf")

@app.post("/api/datasets/{dsid}/reingest_file")
def api_reingest_file(dsid: str, body: ReingestReq):
    if not dataset_exists(dsid):
        raise HTTPException(404, "Dataset not found")
    fp = file_path(dsid, body.filename)
    if not fp.exists():
        raise HTTPException(404, "File not found")
    # optionally purge existing chunks mapped to this file
    removed = 0
    remaining = None
    if body.purge_existing:
        removed, remaining = remove_chunks_by_file(dsid, body.filename)
    # re-extract text chunks from saved file
    import pdfplumber
    from .ingest import chunk_text_with_spans
    with pdfplumber.open(str(fp)) as pdf:
        for page_idx, page in enumerate(pdf.pages):
            raw = page.extract_text() or ""
            text = " ".join(raw.split())
            if not text:
                continue
            for block in chunk_text_with_spans(text, max_chars=body.max_chars, overlap=body.overlap):
                meta = {"file": body.filename, "page": page_idx + 1, "start": block["start"], "end": block["end"]}
                append_text(dsid, block["text"], source=f"pdf:{body.filename}", meta=meta)
    return {"ok": True, "purged": removed, "remaining_after_purge": remaining}

@app.delete("/api/datasets/{dsid}/chunks_by_file")
def api_purge_chunks_by_file(dsid: str, filename: str = Query(..., description="Sanitized filename saved on disk")):
    if not dataset_exists(dsid):
        raise HTTPException(404, "Dataset not found")
    removed, remaining = remove_chunks_by_file(dsid, filename)
    return {"ok": True, "removed": removed, "remaining": remaining}

if __name__ == "__main__":
    uvicorn.run("app.main:app", host="0.0.0.0", port=int(os.getenv("PORT", "8000")), reload=True)
