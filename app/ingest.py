from fastapi import UploadFile
from .storage import append_text, files_dir, safe_filename, ensure_unique_filename
import io, pdfplumber
from typing import List, Dict

async def save_pdf_and_extract_text(dsid: str, file: UploadFile, max_chars: int = 600, overlap: int = 80) -> Dict:
    """
    Saves the uploaded PDF under data/<dsid>/files/<safe_name>.pdf
    Extracts text page-by-page and appends chunk lines with metadata:
      - source: "pdf:<safe_name>"
      - file: <safe_name>
      - page: 1-based page number
      - start, end: character offsets within the page text for this chunk
    Returns {"filename": safe_name, "pages": N}
    """
    content = await file.read()
    # persist file
    safe_name = ensure_unique_filename(dsid, safe_filename(file.filename or "upload.pdf"))
    out_path = files_dir(dsid) / safe_name
    out_path.write_bytes(content)
    # extract text
    pages = 0
    with pdfplumber.open(io.BytesIO(content)) as pdf:
        pages = len(pdf.pages)
        for page_idx, page in enumerate(pdf.pages):
            raw = page.extract_text() or ""
            text = " ".join(raw.split())
            if not text:
                continue
            for block in chunk_text_with_spans(text, max_chars=max_chars, overlap=overlap):
                meta = {"file": safe_name, "page": page_idx + 1, "start": block["start"], "end": block["end"]}
                append_text(dsid, block["text"], source=f"pdf:{safe_name}", meta=meta)
    return {"filename": safe_name, "pages": pages}

def chunk_text_with_spans(text: str, max_chars: int = 600, overlap: int = 80) -> List[Dict]:
    """
    Returns list of {"text":..., "start": int, "end": int} with character spans.
    """
    if not text:
        return []
    chunks: List[Dict] = []
    i = 0
    n = len(text)
    while i < n:
        end = min(i + max_chars, n)
        chunks.append({"text": text[i:end], "start": i, "end": end})
        if end >= n:
            break
        i = max(0, end - overlap)
    return chunks
