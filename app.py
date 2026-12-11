from flask import Flask, jsonify, render_template, request

from core import DocMind

app = Flask(__name__)
app.config["MAX_CONTENT_LENGTH"] = 20 * 1024 * 1024
mind = DocMind()


@app.get("/")
def home():
    return render_template("index.html")


@app.get("/docs")
def docs():
    return jsonify(sorted({c["source"] for c in mind.chunks}))


@app.post("/upload")
def upload():
    f = request.files.get("pdf")
    if not f or not f.filename.lower().endswith(".pdf"):
        return jsonify(error="Choose a PDF file."), 400
    try:
        n = mind.load_pdf(f.stream, f.filename)
    except Exception as e:
        return jsonify(error=str(e)), 400
    return jsonify(message=f"{f.filename} is ready ({n} chunks).")


@app.post("/ask")
def ask():
    question = (request.get_json(silent=True) or {}).get("question", "").strip()
    if not question:
        return jsonify(error="Type a question."), 400
    if not mind.chunks:
        return jsonify(error="Upload a PDF first."), 400
    try:
        answer, hits = mind.ask(question)
    except Exception as e:
        return jsonify(error=str(e)), 502
    return jsonify(answer=answer, sources=hits)


if __name__ == "__main__":
    app.run(host="127.0.0.1", port=5000)