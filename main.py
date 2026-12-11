"""
DocMind FastAPI Backend
========================
Exposes the scratch RAG pipeline via REST API.

Endpoints:
  POST   /upload   — ingest a PDF
  POST   /ask      — query the document
  DELETE /reset    — clear chat history
  GET    /status   — document info
  GET    /health   — health check
"""

import os
import shutil
from fastapi import FastAPI, UploadFile, File, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
from dotenv import load_dotenv
from pipeline import DocMindPipeline

load_dotenv()

app = FastAPI(title="DocMind API", version="1.0.0")

# Allow React frontend (any origin in dev — lock this down in production)
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)

# Single pipeline instance — one document at a time by design.
# Uploading a new PDF replaces the previous one.
pipeline = DocMindPipeline()

GROQ_API_KEY = os.getenv("GROQ_API_KEY", "")
UPLOAD_DIR   = "./uploads"
os.makedirs(UPLOAD_DIR, exist_ok=True)


# ── Request Models ───────────────────────────────────────────

class AskRequest(BaseModel):
    question: str


# ── Routes ───────────────────────────────────────────────────

@app.get("/health")
def health():
    return {
        "status": "ok",
        "embedding": "tfidf-scratch",   # TF-IDF built from scratch (no ML model)
        "llm": "llama3-8b-8192",        # via Groq API
    }


@app.get("/status")
def status():
    if not pipeline.filename:
        return {"loaded": False}
    return {
        "loaded":   True,
        "filename": pipeline.filename,
        "pages":    pipeline.total_pages,
        "chunks":   len(pipeline.chunks),
        "history":  len(pipeline.chat_history),
    }


@app.post("/upload")
async def upload(file: UploadFile = File(...)):
    if not file.filename.endswith(".pdf"):
        raise HTTPException(400, "Only PDF files are supported")

    save_path = os.path.join(UPLOAD_DIR, file.filename)
    with open(save_path, "wb") as f:
        shutil.copyfileobj(file.file, f)

    try:
        result = pipeline.ingest(save_path, file.filename)
    except Exception as e:
        raise HTTPException(500, f"Ingestion failed: {str(e)}")

    return result


@app.post("/ask")
def ask(body: AskRequest):
    if not body.question.strip():
        raise HTTPException(400, "Question cannot be empty")

    if not pipeline.filename:
        raise HTTPException(400, "No document loaded. Upload a PDF first.")

    if not GROQ_API_KEY:
        raise HTTPException(500, "GROQ_API_KEY not set in .env — see .env.example")

    try:
        result = pipeline.query(body.question, GROQ_API_KEY)
    except Exception as e:
        raise HTTPException(500, f"Query failed: {str(e)}")

    return result


@app.delete("/reset")
def reset():
    pipeline.reset_history()
    return {"message": "Chat history cleared"}
