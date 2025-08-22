import os
from fastapi import FastAPI, HTTPException
from fastapi.staticfiles import StaticFiles
from starlette.middleware.wsgi import WSGIMiddleware
from flask import Flask as FlaskApp, render_template_string
from pydantic import BaseModel
import uvicorn

from .storage import create_dataset, list_datasets, delete_dataset, dataset_exists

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

# ----- Pydantic models -----
class CreateDatasetReq(BaseModel):
    name: str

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

if __name__ == "__main__":
    uvicorn.run("app.main:app", host="0.0.0.0", port=int(os.getenv("PORT", "8000")), reload=True)
