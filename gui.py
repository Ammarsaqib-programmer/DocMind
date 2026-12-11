import os, threading, tkinter as tk
from tkinter import filedialog, messagebox, scrolledtext

from core import DocMind

mind = DocMind()
root = tk.Tk()
root.title("DocMind")
root.geometry("700x500")


def run(task, done):
    """Run slow work off the UI thread."""
    def worker():
        try:
            result = task()
            root.after(0, done, result)
        except Exception as e:
            root.after(0, messagebox.showerror, "DocMind", str(e))
    threading.Thread(target=worker, daemon=True).start()


def write(text):
    output.insert("end", text + "\n\n")
    output.see("end")


def open_pdf():
    path = filedialog.askopenfilename(filetypes=[("PDF", "*.pdf")])
    if path:
        name = os.path.basename(path)
        run(lambda: mind.load_pdf(path, name), lambda n: write(f"Loaded {name} ({n} chunks)."))


def ask(event=None):
    question = entry.get().strip()
    if not question:
        return
    if not mind.chunks:
        messagebox.showinfo("DocMind", "Open a PDF first.")
        return
    entry.delete(0, "end")
    write("You: " + question)

    def show(result):
        answer, hits = result
        pages = ", ".join(sorted({f"{h['source']} p.{h['page']}" for h in hits}))
        write(f"DocMind: {answer}\nSources: {pages or 'none'}")

    run(lambda: mind.ask(question), show)


tk.Button(root, text="Open PDF", command=open_pdf).pack(pady=8)
output = scrolledtext.ScrolledText(root, wrap="word")
output.pack(fill="both", expand=True, padx=10)
bar = tk.Frame(root)
bar.pack(fill="x", padx=10, pady=10)
entry = tk.Entry(bar)
entry.pack(side="left", fill="x", expand=True)
entry.bind("<Return>", ask)
tk.Button(bar, text="Ask", command=ask).pack(side="left", padx=(8, 0))
root.mainloop()
