"""Generate Pitch/WHITE_PAPER.md (GitHub-flavoured, LaTeX math) from Pitch/WHITE_PAPER.tex.

Only handles the constructs WHITE_PAPER.tex uses. Inline math becomes $`...`$ and display
math becomes ```math blocks with \\tag{n}, so GitHub typesets both with MathJax.
"""
import re
import sys
from pathlib import Path

pitch = Path(__file__).resolve().parent.parent.parent
tex = (pitch / "WHITE_PAPER.tex").read_text()
MACROS = {r"\HKDF": r"\mathrm{HKDF}", r"\ctx": r"\mathrm{ctx}", r"\Adv": r"\mathrm{Adv}"}

body = tex.split(r"\begin{document}", 1)[1].split(r"\end{document}", 1)[0]
body = re.sub(r"(?m)(?<!\\)%.*$", "", body)

# Numbering pass: equations, sections, tables, figures, theorems, citations.
labels, n = {}, {"eq": 0, "sec": 0, "sub": 0, "tab": 0, "fig": 0, "thm": 0}
cites = {k: i + 1 for i, k in enumerate(re.findall(r"\\bibitem\{([^}]+)\}", body))}
for m in re.finditer(r"\\section\{|\\subsection\{|\\begin\{(equation|table|figure|theorem)\}|\\label\{([^}]+)\}", body):
    t = m.group(0)
    if t == r"\section{": n["sec"] += 1; n["sub"] = 0; last = str(n["sec"])
    elif t == r"\subsection{": n["sub"] += 1; last = f'{n["sec"]}.{n["sub"]}'
    elif m.group(1) == "equation": n["eq"] += 1; last = str(n["eq"])
    elif m.group(1) == "table": n["tab"] += 1; last = str(n["tab"])
    elif m.group(1) == "figure": n["fig"] += 1; last = str(n["fig"])
    elif m.group(1) == "theorem": n["thm"] += 1; last = str(n["thm"])
    else: labels[m.group(2)] = last


def math(s):
    for k, v in MACROS.items():
        s = re.sub(re.escape(k) + r"(?![A-Za-z])", lambda _: v, s)
    return s.strip()


def text(s):
    """Convert running LaTeX text (with inline math) to Markdown."""
    parts = re.split(r"(?<!\\)\$(.+?)(?<!\\)\$", s, flags=re.S)
    out = []
    for i, p in enumerate(parts):
        if i % 2:
            out.append("$`" + math(p) + "`$")
            continue
        p = re.sub(r"\\eqref\{([^}]+)\}", lambda m: f"({labels[m.group(1)]})", p)
        p = re.sub(r"\\ref\{([^}]+)\}", lambda m: labels[m.group(1)], p)
        p = re.sub(r"~?\\cite\{([^}]+)\}", lambda m: " [" + ", ".join(str(cites[c]) for c in m.group(1).split(",")) + "]", p)
        p = re.sub(r"\\emph\{([^}]*)\}", r"*\1*", p)
        p = re.sub(r"\\textbf\{([^}]*)\}", r"**\1**", p)
        p = re.sub(r"\\texttt\{([^}]*)\}", r"`\1`", p)
        p = p.replace(r"\aa", "å").replace("---", "—").replace("--", "–").replace(r"\,", " ")
        p = p.replace(r"\%", "%").replace(r"\ ", " ").replace("{,}", ",").replace("~", " ")
        p = re.sub(r"\.\\\s", ". ", p)
        out.append(p)
    return re.sub(r"[ \t]+", " ", "".join(out)).strip()


def table(block):
    cap = text(re.search(r"\\caption\{(.*?)\}\n", block, re.S).group(1))
    num = re.search(r"\\label\{([^}]+)\}", block).group(1)
    spec = re.search(r"\\begin\{tabularx\}\{[^}]*\}\{(.*?)\}\n", block).group(1)
    cols = [c for c in re.sub(r"@\{\}", "", spec) if c in "lrcX"]
    align = {"l": ":--", "X": ":--", "r": "--:", "c": ":-:"}
    rows = re.search(r"\\midrule(.*?)\\bottomrule", block, re.S).group(1)
    head = re.search(r"\\toprule(.*?)\\midrule", block, re.S).group(1)
    def row(r):
        # Pipes would end a GitHub table cell, so |x| becomes \lvert x \rvert.
        cells = [text(re.sub(r"\|([^|$]+)\|", r"\\lvert \1 \\rvert", c)) for c in r.strip().rstrip("\\").split("&")]
        return "| " + " | ".join(cells) + " |"
    lines = [row(head), "|" + "|".join(align[c] for c in cols) + "|"]
    lines += [row(r) for r in rows.strip().split("\\\\") if r.strip()]
    return "\n".join(lines) + f"\n\n*Table {labels[num]}. {cap}*"


out = []
title = re.search(r"\\title\{\\vspace\{[^}]*\}\\bfseries (.*?)\}\n", tex).group(1)
author = re.search(r"\\author\{(.*?)\}\n\\date", tex, re.S).group(1)
a_lines = [text(re.sub(r"\\normalsize|\\quad|\\\\\[[^]]*\]", lambda m: " · " if m.group(0) == r"\quad" else "\n", l))
           for l in [author]][0]
a_lines = [re.sub(r"\$`\^\{(\d)\}`\$", r"<sup>\1</sup>", l).strip(" ·") for l in a_lines.split("\n") if l.strip()]
out += [f"# {title}", "", a_lines[0] + "  ", *[l + "  " for l in a_lines[1:]], ""]
abstract = re.search(r"\\begin\{abstract\}(.*?)\\smallskip\\noindent\\textbf\{Keywords:\}(.*?)\\end\{abstract\}", body, re.S)
out += ["> **Abstract.** " + text(abstract.group(1).replace(r"\noindent", "")), ">",
        "> **Keywords:** " + text(abstract.group(2)), ""]

main = body.split(r"\section{", 1)[1]
main = r"\section{" + main
ENVS = "equation|theorem|corollary|lemma|proof|table|figure|thebibliography"
tokens = [m.group(0) for m in re.finditer(
    r"\\section\{[^}]*\}|\\subsection\{[^}]*\}|\\begin\{(" + ENVS + r")\}.*?\\end\{\1\}|(?:(?!\\section\{|\\subsection\{|\\begin\{(?:" + ENVS + r")\}).)+",
    main, flags=re.S)]
sec = [0, 0]; thm = {"theorem": 0, "corollary": 0, "lemma": 0}; eq = 0
for t in tokens:
    if not t.strip():
        continue
    if t.startswith(r"\section{"):
        sec = [sec[0] + 1, 0]; out += [f"## {sec[0]} {text(t[9:-1])}", ""]
    elif t.startswith(r"\subsection{"):
        sec[1] += 1; out += [f"### {sec[0]}.{sec[1]} {text(t[12:-1])}", ""]
    elif t.startswith(r"\begin{equation}"):
        eq += 1
        m = re.sub(r"\\label\{[^}]*\}", "", t[len(r"\begin{equation}"):-len(r"\end{equation}")])
        out += ["```math", math(m) + r" \tag{" + str(eq) + "}", "```", ""]
    elif re.match(r"\\begin\{(theorem|corollary|lemma)\}", t):
        kind = re.match(r"\\begin\{(\w+)\}", t).group(1); thm[kind] += 1
        inner = re.sub(r"^\\begin\{\w+\}(\\label\{[^}]*\})?|\\end\{\w+\}$", "", t)
        # A display equation inside a theorem is emitted as its own math block.
        pieces = re.split(r"(\\begin\{equation\}.*?\\end\{equation\})", inner, flags=re.S)
        first = True
        for p in pieces:
            if p.startswith(r"\begin{equation}"):
                eq += 1
                m = re.sub(r"\\label\{[^}]*\}", "", p[len(r"\begin{equation}"):-len(r"\end{equation}")])
                out += ["```math", math(m) + r" \tag{" + str(eq) + "}", "```", ""]
            elif p.strip():
                lead = f"**{kind.capitalize()} {thm[kind]}.** " if first else ""
                out += [lead + "*" + text(p) + "*", ""]; first = False
    elif t.startswith(r"\begin{proof}"):
        out += ["*Proof.* " + text(t[len(r"\begin{proof}"):-len(r"\end{proof}")]) + r" $`\square`$", ""]
    elif t.startswith(r"\begin{table}"):
        out += [table(t), ""]
    elif t.startswith(r"\begin{figure}"):
        cap = text(re.search(r"\\caption\{(.*?)\}\n", t, re.S).group(1))
        num = labels[re.search(r"\\label\{([^}]+)\}", t).group(1)]
        out += [f"![Figure {num}](assets/wp_fig_alarm.svg)", "", f"*Figure {num}. {cap}*", ""]
    elif t.startswith(r"\begin{thebibliography}"):
        out += ["## References", ""]
        for i, item in enumerate(re.findall(r"\\bibitem\{[^}]+\}(.*?)(?=\\bibitem|\\end\{thebibliography\})", t, re.S), 1):
            out.append(f"{i}. " + re.sub(r"\*\*(\d+)\*\*", r"\1", text(item)))
        out.append("")
    else:
        t = re.sub(r"\\(begingroup|endgroup|footnotesize|noindent)|\\setlength\{[^}]*\}\{[^}]*\}", "", t)
        for para in re.split(r"\n\s*\n", t):
            if para.strip():
                out += [text(para), ""]

md = "<!-- Generated from WHITE_PAPER.tex by assets/build/tex_to_md.py; edit the .tex instead. -->\n\n" + "\n".join(out).rstrip() + "\n"
(pitch / "WHITE_PAPER.md").write_text(md)
leftover = sorted(set(re.findall(r"\\[A-Za-z]+", re.sub(r"\$`.*?`\$|```math.*?```", "", md, flags=re.S))))
if leftover:
    sys.exit(f"unconverted LaTeX commands in WHITE_PAPER.md: {leftover}")
