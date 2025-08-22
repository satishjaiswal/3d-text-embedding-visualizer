#!/bin/bash
set -e

echo "Setting up virtual environment..."
source .venv/bin/activate || (python3 -m venv .venv && source .venv/bin/activate)

echo "Installing dependencies..."
pip install --upgrade pip
pip install -r requirements.txt

echo "Warming up embedding model..."
python -c "
from sentence_transformers import SentenceTransformer
print('Downloading/warming model: sentence-transformers/all-MiniLM-L6-v2')
model = SentenceTransformer('sentence-transformers/all-MiniLM-L6-v2')
print('Model ready.')
"

echo "Starting dev server on http://localhost:8000/ui"
uvicorn app.main:app --host 0.0.0.0 --port 8000 --reload
