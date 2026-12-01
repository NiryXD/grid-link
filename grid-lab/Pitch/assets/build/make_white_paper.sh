#!/usr/bin/env bash
# Build Pitch/WHITE_PAPER.pdf (two pages, two columns, Times) from WHITE_PAPER.tex with Tectonic,
# then regenerate WHITE_PAPER.md (GitHub-rendered LaTeX math) from the same .tex.
# The .tex is the source; do not edit WHITE_PAPER.md by hand.
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
pitch="$(cd "$here/../.." && pwd)"
py="${PYTHON:-$(ls "$HOME"/.qbraid/environments/*/pyenv/bin/python 2>/dev/null | while read -r p; do "$p" -c "import matplotlib" 2>/dev/null && echo "$p" && break; done)}"   # any env with matplotlib
tectonic="${TECTONIC:-$(command -v tectonic || echo "$HOME/tools/tectonic")}"

"${py:-python3}" "$here/make_white_paper_fig.py"            # Figure 1 (PDF for LaTeX, SVG for Markdown)
"$tectonic" --outdir "$pitch" "$pitch/WHITE_PAPER.tex"
python3 "$here/tex_to_md.py"
pdfinfo "$pitch/WHITE_PAPER.pdf" 2>/dev/null | grep -E '^Pages' || true
