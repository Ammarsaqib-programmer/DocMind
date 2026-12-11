import { useState, useRef, useEffect } from "react";

// ── Config ────────────────────────────────────────────────────────────────────
const MOCK = false;
const API  = "http://localhost:8000";

const SUGGESTED_QUESTIONS = [
  "What is the main topic of this document?",
  "Summarize the key findings",
  "What conclusions does the author draw?",
  "List the most important points",
];

// ── Mock helpers (only used when MOCK=true) ───────────────────────────────────
const mockIngest = () =>
  new Promise(res =>
    setTimeout(() => res({ message: "Ingested", chunks: 47, pages: 6, vocab_size: 312, filename: "sample.pdf" }), 1800)
  );

const mockAsk = q =>
  new Promise(res =>
    setTimeout(() => res({
      answer: `Based on the document, here is what I found about "${q}":\n\nThe document covers this topic across multiple sections. Key details include structured data extraction using TF-IDF vectorization, cosine similarity search for retrieval, and LLaMA3 via Groq for grounded answer generation.`,
      sources: [
        { page: 2, snippet: "The chunking strategy uses a sliding window approach with configurable overlap...", score: 0.421 },
        { page: 5, snippet: "TF-IDF assigns higher weights to rare important words and lower weights to common...", score: 0.387 },
        { page: 1, snippet: "DocMind is a document intelligence system built completely from scratch without...", score: 0.312 },
      ],
    }), 1600)
  );

// ── API calls ─────────────────────────────────────────────────────────────────
async function apiUpload(file) {
  if (MOCK) return mockIngest();
  const form = new FormData();
  form.append("file", file);
  const res = await fetch(`${API}/upload`, { method: "POST", body: form });
  if (!res.ok) {
    const err = await res.json();
    throw new Error(err.detail || "Upload failed");
  }
  return res.json();
}

async function apiAsk(question) {
  if (MOCK) return mockAsk(question);
  const res = await fetch(`${API}/ask`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ question }),
  });
  if (!res.ok) {
    const err = await res.json();
    throw new Error(err.detail || "Request failed");
  }
  return res.json();
}

async function apiReset() {
  if (!MOCK) await fetch(`${API}/reset`, { method: "DELETE" }).catch(() => {});
}

async function apiHealth() {
  const res = await fetch(`${API}/health`);
  return res.ok;
}

// ── Sub-components ────────────────────────────────────────────────────────────

function PipelineStep({ num, label, tech }) {
  return (
    <div className="pipeline-step">
      <span className="step-num">{num}</span>
      <span className="step-label">{label}</span>
      <span className="step-tech">{tech}</span>
    </div>
  );
}

function UploadZone({ file, onFile, dragOver, onDragOver, onDragLeave, onDrop }) {
  const fileRef = useRef();
  return (
    <div
      className={`dropzone ${dragOver ? "drag-over" : ""} ${file ? "has-file" : ""}`}
      onDragOver={e => { e.preventDefault(); onDragOver(); }}
      onDragLeave={onDragLeave}
      onDrop={e => { e.preventDefault(); onDrop(e.dataTransfer.files[0]); }}
      onClick={() => fileRef.current.click()}
    >
      <input
        ref={fileRef}
        type="file"
        accept=".pdf"
        style={{ display: "none" }}
        onChange={e => onFile(e.target.files[0])}
      />
      <div className="dropzone-icon">{file ? "PDF" : "UP"}</div>
      {file ? (
        <>
          <div className="dropzone-filename">{file.name}</div>
          <div className="dropzone-meta">{(file.size / 1024).toFixed(1)} KB · ready</div>
        </>
      ) : (
        <>
          <div className="dropzone-hint">Drop PDF here or click to browse</div>
          <div className="dropzone-sub">Only .pdf supported</div>
        </>
      )}
    </div>
  );
}

function DocInfoBar({ docInfo }) {
  return (
    <div className="doc-info-bar">
      <span className="doc-icon">PDF</span>
      <span className="doc-name">{docInfo?.filename}</span>
      <span className="dot-sep">·</span>
      <span className="doc-stat">{docInfo?.chunks} chunks</span>
      <span className="dot-sep">·</span>
      <span className="doc-stat">{docInfo?.pages} pages</span>
      <span className="dot-sep">·</span>
      <span className="doc-stat">{docInfo?.vocab_size} terms</span>
      <div style={{ flex: 1 }} />
      <div className="live-dot" />
      <span className="live-label">LIVE</span>
    </div>
  );
}

function SourceCard({ source }) {
  return (
    <div className="source-card">
      <span className="source-page">p.{source.page}</span>
      <span className="source-score">score:{source.score}</span>
      <span className="source-snippet">{source.snippet}</span>
    </div>
  );
}

function Message({ msg }) {
  if (msg.role === "system") {
    return <div className="msg-system">{msg.text}</div>;
  }
  if (msg.role === "user") {
    return (
      <div className="msg-row msg-row--user">
        <div className="bubble bubble--user">{msg.text}</div>
      </div>
    );
  }
  if (msg.role === "error") {
    return <div className="msg-error">{msg.text}</div>;
  }
  // assistant
  return (
    <div className="msg-row msg-row--assistant">
      <div className="avatar">D</div>
      <div className="msg-body">
        <div className="bubble bubble--assistant">{msg.text}</div>
        {msg.sources?.length > 0 && (
          <div className="sources">
            <div className="sources-label">Retrieved sources</div>
            {msg.sources.map((s, i) => <SourceCard key={i} source={s} />)}
          </div>
        )}
      </div>
    </div>
  );
}

function ThinkingIndicator() {
  return (
    <div className="msg-row msg-row--assistant fadein">
      <div className="avatar">D</div>
      <div className="bubble bubble--assistant bubble--thinking">
        <span className="dot" /><span className="dot" /><span className="dot" />
      </div>
    </div>
  );
}

// ── Main component ────────────────────────────────────────────────────────────
export default function DocMind() {
  const [file,      setFile]      = useState(null);
  const [uploaded,  setUploaded]  = useState(false);
  const [uploading, setUploading] = useState(false);
  const [docInfo,   setDocInfo]   = useState(null);
  const [messages,  setMessages]  = useState([]);
  const [input,     setInput]     = useState("");
  const [loading,   setLoading]   = useState(false);
  const [dragOver,  setDragOver]  = useState(false);
  const [error,     setError]     = useState("");
  const [backendOK, setBackendOK] = useState(null);

  const bottomRef = useRef();
  const inputRef  = useRef();

  useEffect(() => {
    if (MOCK) { setBackendOK(true); return; }
    apiHealth().then(setBackendOK).catch(() => setBackendOK(false));
  }, []);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, loading]);

  const handleFile = f => {
    if (!f) return;
    if (!f.name.endsWith(".pdf")) { setError("Only PDF files are supported."); return; }
    setError("");
    setFile(f);
  };

  const handleUpload = async () => {
    if (!file || uploading) return;
    setUploading(true);
    setError("");
    try {
      const data = await apiUpload(file);
      setDocInfo(data);
      setUploaded(true);
      setMessages([{
        role: "system",
        text: `Document ready — ${data.chunks} chunks · ${data.pages} pages · ${data.vocab_size} unique terms indexed.`,
      }]);
    } catch (e) {
      setError(e.message || "Upload failed. Is the backend running?");
    } finally {
      setUploading(false);
    }
  };

  const handleAsk = async question => {
    const q = (question || input).trim();
    if (!q || loading) return;
    setInput("");
    setError("");
    setMessages(m => [...m, { role: "user", text: q }]);
    setLoading(true);
    try {
      const data = await apiAsk(q);
      setMessages(m => [...m, { role: "assistant", text: data.answer, sources: data.sources }]);
    } catch (e) {
      setMessages(m => [...m, { role: "error", text: e.message || "Request failed." }]);
    } finally {
      setLoading(false);
      setTimeout(() => inputRef.current?.focus(), 80);
    }
  };

  const handleReset = async () => {
    await apiReset();
    setFile(null); setUploaded(false); setDocInfo(null);
    setMessages([]); setInput(""); setError("");
  };

  return (
    <div className="app">
      <style>{CSS}</style>

      {/* Top Bar */}
      <header className="topbar">
        <div className="topbar-brand">
          <div className="logo">D</div>
          <div>
            <div className="brand-name">DocMind</div>
            <div className="brand-sub">RAG · Built From Scratch</div>
          </div>
        </div>
        <div className="topbar-right">
          {!MOCK && backendOK !== null && (
            <div className="backend-status">
              <div className={`status-dot ${backendOK ? "ok" : "err"}`} />
              <span className={`status-label ${backendOK ? "ok" : "err"}`}>
                {backendOK ? "BACKEND OK" : "BACKEND OFFLINE"}
              </span>
            </div>
          )}
          {MOCK && <span className="mock-badge">MOCK</span>}
          {uploaded && (
            <button className="reset-btn" onClick={handleReset}>
              New doc
            </button>
          )}
          <div className="traffic-lights">
            {["#ff5f57","#febc2e","#28c840"].map(c => (
              <div key={c} style={{ width:9, height:9, borderRadius:"50%", background:c }} />
            ))}
          </div>
        </div>
      </header>

      {/* Main */}
      <main className="main">
        {!uploaded ? (
          // ── Upload screen ──
          <div className="upload-screen">
            <div className="hero">
              <h1 className="hero-title">Ask your documents</h1>
              <p className="hero-sub">
                Upload a PDF → chunks → TF-IDF index → semantic search → LLM answer
              </p>
            </div>

            <div className="pipeline-steps">
              {[
                ["01","Extract","PyPDF2"],
                ["02","Chunk","Sliding Window"],
                ["03","Index","TF-IDF Scratch"],
                ["04","Search","Cosine Similarity"],
                ["05","Answer","Groq LLaMA3"],
              ].map(([n,l,t]) => <PipelineStep key={n} num={n} label={l} tech={t} />)}
            </div>

            <UploadZone
              file={file}
              onFile={handleFile}
              dragOver={dragOver}
              onDragOver={() => setDragOver(true)}
              onDragLeave={() => setDragOver(false)}
              onDrop={f => { setDragOver(false); handleFile(f); }}
            />

            {error && <div className="error-box">{error}</div>}

            <button
              className={`upload-btn ${file && !uploading ? "active" : ""}`}
              onClick={handleUpload}
              disabled={!file || uploading}
            >
              {uploading ? (
                <span className="uploading-indicator">
                  <span className="dot"/><span className="dot"/><span className="dot"/>
                  <span>INDEXING...</span>
                </span>
              ) : "UPLOAD & INDEX"}
            </button>
          </div>

        ) : (
          // ── Chat screen ──
          <div className="chat-screen">
            <DocInfoBar docInfo={docInfo} />

            <div className="messages">
              {messages.map((msg, i) => <Message key={i} msg={msg} />)}
              {loading && <ThinkingIndicator />}
              <div ref={bottomRef} />
            </div>

            {messages.length <= 1 && (
              <div className="suggestions">
                {SUGGESTED_QUESTIONS.map(q => (
                  <button key={q} className="suggestion-chip" onClick={() => handleAsk(q)}>
                    {q}
                  </button>
                ))}
              </div>
            )}

            <div className="input-row">
              <input
                ref={inputRef}
                className="chat-input"
                value={input}
                onChange={e => setInput(e.target.value)}
                onKeyDown={e => e.key === "Enter" && !e.shiftKey && handleAsk()}
                placeholder="Ask anything about your document..."
              />
              <button
                className="send-btn"
                onClick={() => handleAsk()}
                disabled={!input.trim() || loading}
              >
                →
              </button>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}

// ── Styles ────────────────────────────────────────────────────────────────────
const CSS = `
  @import url('https://fonts.googleapis.com/css2?family=IBM+Plex+Mono:wght@300;400;500;600;700&family=Syne:wght@700;800&display=swap');

  *, *::before, *::after { box-sizing: border-box; margin: 0; padding: 0; }

  ::-webkit-scrollbar { width: 4px; }
  ::-webkit-scrollbar-track { background: #0a0a10; }
  ::-webkit-scrollbar-thumb { background: #1e1e30; border-radius: 2px; }

  /* ── Tokens ── */
  :root {
    --bg:        #050508;
    --bg2:       #09090f;
    --bg3:       #07070e;
    --border:    #1a1a2e;
    --border2:   #141420;
    --accent:    #00e5a0;
    --accent-dim:#00e5a022;
    --text:      #c8c8d8;
    --text-muted:#444;
    --text-dim:  #333;
    --error:     #ff6b6b;
    --font-mono: 'IBM Plex Mono', 'Fira Code', monospace;
    --font-display: 'Syne', sans-serif;
  }

  /* ── Layout ── */
  .app {
    min-height: 100vh;
    background: var(--bg);
    font-family: var(--font-mono);
    color: var(--text);
    display: flex;
    flex-direction: column;
  }
  .main {
    flex: 1;
    display: flex;
    flex-direction: column;
    max-width: 860px;
    width: 100%;
    margin: 0 auto;
    padding: 0 20px;
  }

  /* ── Top bar ── */
  .topbar {
    padding: 13px 28px;
    border-bottom: 1px solid #0f0f1e;
    display: flex;
    align-items: center;
    justify-content: space-between;
    background: var(--bg);
    position: sticky;
    top: 0;
    z-index: 10;
  }
  .topbar-brand { display: flex; align-items: center; gap: 12px; }
  .topbar-right { display: flex; align-items: center; gap: 12px; }
  .logo {
    width: 32px; height: 32px; border-radius: 8px; flex-shrink: 0;
    background: linear-gradient(135deg, var(--accent), #00b8ff);
    display: flex; align-items: center; justify-content: center;
    font-size: 14px; font-weight: 800; color: var(--bg);
    font-family: var(--font-display);
  }
  .brand-name {
    font-family: var(--font-display);
    font-size: 16px; font-weight: 800; color: #fff; letter-spacing: -0.5px;
  }
  .brand-sub { font-size: 9px; color: #2a2a40; letter-spacing: 2px; text-transform: uppercase; }
  .backend-status { display: flex; align-items: center; gap: 6px; }
  .status-dot { width: 6px; height: 6px; border-radius: 50%; }
  .status-dot.ok  { background: var(--accent); box-shadow: 0 0 6px var(--accent); }
  .status-dot.err { background: var(--error);  box-shadow: 0 0 6px var(--error); }
  .status-label { font-size: 10px; letter-spacing: 1px; }
  .status-label.ok  { color: #2a5a40; }
  .status-label.err { color: #5a2a2a; }
  .mock-badge {
    font-size: 9px; padding: 3px 8px; border-radius: 4px;
    background: #1a1200; color: #f0a500; border: 1px solid #f0a50033;
    letter-spacing: 1px; text-transform: uppercase;
  }
  .reset-btn {
    background: none; border: 1px solid var(--border); border-radius: 6px;
    color: var(--text-muted); font-size: 11px; padding: 5px 12px;
    cursor: pointer; font-family: var(--font-mono); transition: all .15s;
    letter-spacing: 1px;
  }
  .reset-btn:hover { color: var(--error); border-color: #ff6b6b55; }
  .traffic-lights { display: flex; gap: 5px; }

  /* ── Upload screen ── */
  .upload-screen {
    flex: 1; display: flex; flex-direction: column;
    align-items: center; justify-content: center; gap: 28px; padding: 40px 0;
  }
  .hero { text-align: center; }
  .hero-title {
    font-family: var(--font-display);
    font-size: 34px; font-weight: 800; color: #fff;
    letter-spacing: -2px; line-height: 1.1;
  }
  .hero-sub { font-size: 12px; color: var(--text-dim); margin-top: 10px; line-height: 1.7; }

  .pipeline-steps { display: flex; gap: 8px; flex-wrap: wrap; justify-content: center; }
  .pipeline-step {
    padding: 8px 12px; border-radius: 8px;
    background: #08080f; border: 1px solid var(--border2);
    display: flex; flex-direction: column; align-items: center; gap: 3px; min-width: 90px;
  }
  .step-num   { font-size: 9px;  color: #00e5a066; letter-spacing: 2px; }
  .step-label { font-size: 11px; color: #888; }
  .step-tech  { font-size: 9px;  color: var(--text-dim); }

  .dropzone {
    width: 100%; max-width: 500px;
    border: 1.5px dashed #1a1a2e; border-radius: 14px; padding: 44px 32px;
    display: flex; flex-direction: column; align-items: center; gap: 10px;
    cursor: pointer; background: var(--bg3); transition: all .2s;
  }
  .dropzone:hover, .dropzone.drag-over {
    border-color: var(--accent); background: #00e5a008;
  }
  .dropzone.has-file { border-color: #00e5a055; background: #001810; }
  .dropzone-icon {
    width: 36px; height: 36px; border-radius: 8px;
    background: var(--border2); display: flex; align-items: center;
    justify-content: center; font-size: 10px; color: var(--text-muted);
    font-weight: 700; letter-spacing: 0.5px;
  }
  .dropzone.has-file .dropzone-icon { background: #00e5a022; color: var(--accent); }
  .dropzone-filename { font-size: 13px; color: var(--accent); font-weight: 600; }
  .dropzone-meta     { font-size: 11px; color: #2a4a3a; }
  .dropzone-hint     { font-size: 13px; color: #555; }
  .dropzone-sub      { font-size: 10px; color: #2a2a40; }

  .error-box {
    font-size: 12px; color: var(--error);
    background: #150808; border: 1px solid #ff6b6b22;
    border-radius: 8px; padding: 10px 16px; max-width: 500px; width: 100%;
  }

  .upload-btn {
    padding: 13px 44px; border-radius: 10px;
    background: #0f0f1e; color: #2a2a3a;
    border: none; font-size: 12px; font-weight: 700;
    font-family: var(--font-mono); cursor: not-allowed;
    letter-spacing: 1.5px; transition: all .2s;
  }
  .upload-btn.active { background: var(--accent); color: var(--bg); cursor: pointer; }
  .upload-btn.active:hover { opacity: 0.88; }
  .uploading-indicator { display: flex; align-items: center; gap: 8px; }

  /* ── Chat screen ── */
  .chat-screen {
    flex: 1; display: flex; flex-direction: column; padding-top: 18px;
  }

  .doc-info-bar {
    padding: 9px 14px; border-radius: 8px; margin-bottom: 14px;
    background: #080f0a; border: 1px solid #00e5a01a;
    display: flex; align-items: center; gap: 10px; flex-wrap: wrap;
  }
  .doc-icon  { font-size: 10px; font-weight: 700; color: var(--accent); letter-spacing: 0.5px; }
  .doc-name  { font-size: 12px; color: var(--accent); }
  .dot-sep   { font-size: 10px; color: #1a3a28; }
  .doc-stat  { font-size: 10px; color: #1a4a30; }
  .live-dot  { width: 5px; height: 5px; border-radius: 50%; background: var(--accent); box-shadow: 0 0 5px var(--accent); }
  .live-label { font-size: 9px; color: #1a4a30; letter-spacing: 2px; }

  .messages {
    flex: 1; overflow-y: auto;
    display: flex; flex-direction: column; gap: 14px;
    padding-bottom: 14px; min-height: 0; max-height: 52vh;
  }

  /* Animations */
  @keyframes fadeUp { from { opacity:0; transform:translateY(7px); } to { opacity:1; transform:translateY(0); } }
  @keyframes pulse  { 0%,100%{opacity:.3} 50%{opacity:1} }
  .fadein { animation: fadeUp .28s ease forwards; }
  .dot {
    display: inline-block; width: 5px; height: 5px;
    border-radius: 50%; background: var(--accent);
  }
  .dot:nth-child(1) { animation: pulse 1.2s 0.0s infinite ease-in-out; }
  .dot:nth-child(2) { animation: pulse 1.2s 0.2s infinite ease-in-out; }
  .dot:nth-child(3) { animation: pulse 1.2s 0.4s infinite ease-in-out; }

  /* Messages */
  .msg-system { text-align: center; font-size: 11px; color: #1a4a30; padding: 4px 0; }
  .msg-error  { text-align: center; font-size: 12px; color: var(--error); padding: 6px 0; }
  .msg-row    { display: flex; gap: 10px; align-items: flex-start; }
  .msg-row--user      { justify-content: flex-end; }
  .msg-row--assistant { justify-content: flex-start; }
  .msg-body   { flex: 1; }

  .avatar {
    width: 26px; height: 26px; border-radius: 6px; flex-shrink: 0;
    background: linear-gradient(135deg, var(--accent), #00b8ff);
    display: flex; align-items: center; justify-content: center;
    font-size: 11px; font-weight: 800; color: var(--bg);
    font-family: var(--font-display);
  }

  .bubble {
    padding: 11px 15px;
    font-size: 13px; line-height: 1.8;
  }
  .bubble--user {
    max-width: 76%; border-radius: 12px 12px 2px 12px;
    background: #081810; border: 1px solid var(--accent-dim); color: #c0ecd0;
  }
  .bubble--assistant {
    border-radius: 2px 12px 12px 12px;
    background: var(--bg2); border: 1px solid var(--border);
    color: var(--text); white-space: pre-wrap;
  }
  .bubble--thinking { display: flex; gap: 5px; align-items: center; }

  .sources       { margin-top: 7px; }
  .sources-label { font-size: 9px; color: #2a2a40; letter-spacing: 2px; margin-bottom: 5px; text-transform: uppercase; }
  .source-card {
    padding: 7px 11px; border-radius: 5px; margin-bottom: 4px;
    background: #060610; border: 1px solid #111122;
    font-size: 11px; color: var(--text-muted); line-height: 1.5;
    transition: border-color .15s;
  }
  .source-card:hover { border-color: #00e5a033; }
  .source-page  { color: #00e5a044; margin-right: 6px; }
  .source-score { color: #1a3a50; margin-right: 8px; }

  /* Suggestions */
  .suggestions { display: flex; flex-wrap: wrap; gap: 6px; margin-bottom: 10px; }
  .suggestion-chip {
    font-size: 11px; padding: 6px 12px; border-radius: 20px;
    background: var(--bg3); color: var(--text-muted);
    border: 1px solid #111120; font-family: var(--font-mono);
    cursor: pointer; transition: all .15s;
  }
  .suggestion-chip:hover {
    background: #0d1a15; border-color: #00e5a055; color: var(--accent);
  }

  /* Input row */
  .input-row {
    display: flex; gap: 8px;
    padding: 12px 0 20px; border-top: 1px solid #0d0d1a;
  }
  .chat-input {
    flex: 1; padding: 11px 15px; border-radius: 9px;
    background: var(--bg2); border: 1px solid var(--border);
    color: var(--text); font-size: 13px; font-family: var(--font-mono);
    outline: none; transition: border-color .15s;
  }
  .chat-input:focus { border-color: #00e5a044; }
  .send-btn {
    padding: 11px 18px; border-radius: 9px;
    background: var(--accent); color: var(--bg);
    border: none; font-size: 14px; font-weight: 700;
    font-family: var(--font-mono); cursor: pointer; transition: all .15s;
  }
  .send-btn:hover:not(:disabled) { opacity: 0.85; }
  .send-btn:disabled { opacity: 0.3; cursor: not-allowed; }
`;
