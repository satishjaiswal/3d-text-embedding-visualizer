import json, uuid, time, shutil
from pathlib import Path
from typing import Dict, List, Tuple
import re

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / "data"
DATA.mkdir(exist_ok=True)

def _ds_path(dsid: str) -> Path:
    return DATA / dsid

def create_dataset(name: str) -> Dict:
    dsid = uuid.uuid4().hex[:12]
    p = _ds_path(dsid)
    p.mkdir(parents=True, exist_ok=True)
    meta = {"id": dsid, "name": name}
    (p / "meta.json").write_text(json.dumps(meta, indent=2), encoding="utf-8")
    # initialize chunks file
    (p / "chunks.jsonl").touch()
    return meta

def list_datasets() -> List[Dict]:
    out = []
    for d in DATA.iterdir():
        meta_file = d / "meta.json"
        if meta_file.exists():
            try:
                out.append(json.loads(meta_file.read_text(encoding="utf-8")))
            except Exception:
                continue
    out.sort(key=lambda m: m.get("name","").lower())
    return out

def delete_dataset(dsid: str) -> None:
    shutil.rmtree(_ds_path(dsid), ignore_errors=True)

def dataset_exists(dsid: str) -> bool:
    return (_ds_path(dsid) / "meta.json").exists()

# ---------- Chunks persistence ----------
def chunks_path(dsid: str) -> Path:
    return _ds_path(dsid) / "chunks.jsonl"

def append_text(dsid: str, text: str, source: str = "manual", meta: Dict = None):
    text = (text or "").strip()
    if not text:
        return
    line = {
        "pid": uuid.uuid4().hex[:16],
        "text": text,
        "source": source,
        "ts": time.time(),
    }
    if meta:
        # Only add simple JSON-serializable fields
        for k in ("file","page","start","end"):
            if k in meta:
                line[k] = meta[k]
    p = chunks_path(dsid)
    with p.open("a", encoding="utf-8") as f:
        f.write(json.dumps(line, ensure_ascii=False) + "\n")

def read_chunks(dsid: str) -> List[Dict]:
    p = chunks_path(dsid)
    if not p.exists():
        return []
    items: List[Dict] = []
    for line in p.read_text(encoding="utf-8").splitlines():
        if not line.strip():
            continue
        try:
            items.append(json.loads(line))
        except Exception:
            continue
    return items

# ---------- Artifact paths ----------
def embeddings_path(dsid: str) -> Path:
    return _ds_path(dsid) / "embeddings.npy"

def umap_path(dsid: str) -> Path:
    return _ds_path(dsid) / "umap.npy"

def faiss_path(dsid: str) -> Path:
    return _ds_path(dsid) / "faiss.index"

def clusters_path(dsid: str) -> Path:
    return _ds_path(dsid) / "clusters.json"

def remove_artifacts(dsid: str) -> Dict[str, bool]:
    """Remove derived artifacts so they can be rebuilt."""
    removed = {}
    for p in [embeddings_path(dsid), umap_path(dsid), faiss_path(dsid), clusters_path(dsid)]:
        try:
            p.unlink(missing_ok=True)  # py3.8+: replace with exists() check + unlink() if needed
            removed[str(p.name)] = True
        except Exception:
            removed[str(p.name)] = False
    return removed

def remove_points(dsid: str, pids: List[str]) -> Tuple[int, int]:
    """
    Remove any chunk lines whose pid is in pids.
    Returns (removed_count, remaining_count). Also clears artifacts.
    """
    p = chunks_path(dsid)
    if not p.exists(): 
        return (0, 0)
    target = set(pids or [])
    items: List[Dict] = []
    removed = 0
    for line in p.read_text(encoding="utf-8").splitlines():
        if not line.strip():
            continue
        try:
            obj = json.loads(line)
        except Exception:
            continue
        if obj.get("pid") in target:
            removed += 1
        else:
            items.append(obj)
    # atomic-ish rewrite
    tmp = p.with_suffix(".jsonl.tmp")
    tmp.write_text("\n".join(json.dumps(x, ensure_ascii=False) for x in items) + ("\n" if items else ""), encoding="utf-8")
    tmp.replace(p)
    # invalidate artifacts
    remove_artifacts(dsid)
    return (removed, len(items))

# ---------- Files persistence ----------
def files_dir(dsid: str) -> Path:
    d = _ds_path(dsid) / "files"
    d.mkdir(exist_ok=True, parents=True)
    return d

_SAFE_RE = re.compile(r'[^A-Za-z0-9._-]+')
def safe_filename(name: str) -> str:
    name = name or "upload.pdf"
    name = _SAFE_RE.sub("_", name).strip("._")
    if not name.lower().endswith(".pdf"):
        name += ".pdf"
    return name or "upload.pdf"

def ensure_unique_filename(dsid: str, filename: str) -> str:
    base = filename
    d = files_dir(dsid)
    if not (d / base).exists():
        return base
    stem = Path(base).stem
    suf = Path(base).suffix or ".pdf"
    i = 2
    while True:
        cand = f"{stem}-{i}{suf}"
        if not (d / cand).exists():
            return cand
        i += 1

def file_path(dsid: str, filename: str) -> Path:
    return files_dir(dsid) / filename

def remove_chunks_by_file(dsid: str, filename: str) -> Tuple[int, int]:
    """
    Remove all chunks whose source matches this file (by sanitized filename),
    i.e. source == f"pdf:{filename}" OR line.get('file') == filename.
    Returns (removed_count, remaining_count). Also clears artifacts.
    """
    p = chunks_path(dsid)
    if not p.exists():
        return (0, 0)
    target = filename
    items: List[Dict] = []
    removed = 0
    for line in p.read_text(encoding="utf-8").splitlines():
        if not line.strip():
            continue
        try:
            obj = json.loads(line)
        except Exception:
            continue
        src = obj.get("source","")
        fmeta = obj.get("file","")
        if src == f"pdf:{target}" or fmeta == target:
            removed += 1
        else:
            items.append(obj)
    tmp = p.with_suffix(".jsonl.tmp")
    tmp.write_text("\n".join(json.dumps(x, ensure_ascii=False) for x in items) + ("\n" if items else ""), encoding="utf-8")
    tmp.replace(p)
    remove_artifacts(dsid)
    return (removed, len(items))
