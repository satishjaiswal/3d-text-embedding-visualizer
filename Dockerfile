FROM python:3.11-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    EMBEDDING_MODEL=sentence-transformers/all-MiniLM-L6-v2 \
    HF_HOME=/models

WORKDIR /app

COPY requirements.txt /app/
RUN apt-get update && apt-get install -y --no-install-recommends build-essential && \
    pip install --no-cache-dir -r requirements.txt && \
    apt-get purge -y build-essential && apt-get autoremove -y && \
    rm -rf /var/lib/apt/lists/*

COPY . /app/

# Optional: create an internal venv inside container
RUN python -m venv /opt/venv && . /opt/venv/bin/activate && pip install --no-cache-dir -r requirements.txt

EXPOSE 8000
VOLUME ["/app/data", "/models"]

CMD ["/bin/bash", "-lc", ". /opt/venv/bin/activate && uvicorn app.main:app --host 0.0.0.0 --port 8000"]
