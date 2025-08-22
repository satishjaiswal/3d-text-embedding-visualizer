import json
import uuid
from pathlib import Path
from typing import Dict, List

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
    import shutil
    shutil.rmtree(_ds_path(dsid), ignore_errors=True)

def dataset_exists(dsid: str) -> bool:
    return (_ds_path(dsid) / "meta.json").exists()
