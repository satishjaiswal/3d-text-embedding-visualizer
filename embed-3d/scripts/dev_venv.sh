#!/usr/bin/env bash
set -euo pipefail
python3 -m venv .venv
source .venv/bin/activate
python -m pip install --upgrade pip
pip install -r requirements.txt
echo "Starting dev server on http://localhost:8000/ui"
uvicorn app.main:app --host 0.0.0.0 --port 8000 --reload
