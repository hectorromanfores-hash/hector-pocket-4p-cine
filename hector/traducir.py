#!/usr/bin/env python3
"""Pone el español (hector/es.json) en los textos de OpenCine. Uso: traducir.py <carpeta de OpenCine>."""
import json, pathlib, sys
here = pathlib.Path(__file__).parent
es = json.loads((here / "es.json").read_text(encoding="utf-8"))
for f in sorted((pathlib.Path(sys.argv[1]) / "Sources").glob("*/Resources/Localizable.xcstrings")):
    d = json.loads(f.read_text(encoding="utf-8")); n = 0
    for key, row in d["strings"].items():
        if key in es:
            row.setdefault("localizations", {})["es"] = {"stringUnit": {"state": "translated", "value": es[key]}}; n += 1
    f.write_text(json.dumps(d, ensure_ascii=False, indent=2), encoding="utf-8")
    print(f.parent.parent.name, n)

# Textos escritos a mano dentro del código: «=nombre» cambia una constante; lo demás, el texto exacto.
import re
file = None; misses = []
def save():
    if file: file.write_text(text, encoding="utf-8")
for line in (here / "es-fijos.txt").read_text(encoding="utf-8").splitlines():
    if line.startswith("@"):
        save(); file = pathlib.Path(sys.argv[1]) / "Sources" / line[1:]; text = file.read_text(encoding="utf-8"); continue
    old, new = line.split("|", 1)
    if old.startswith("="):
        text, n = re.subn(r'(static let ' + old[1:] + r'\s*=\s*)"(?:[^"\\]|\\.)*"(?=[ \t]*(?://.*)?\n(?!\s*\+))', lambda m: m[1] + '"' + new + '"', text)
    else:
        n = text.count('"' + old + '"'); text = text.replace('"' + old + '"', '"' + new + '"')
    if not n: misses.append((file.name, old))
save()
print("fijos sin sitio:", misses)
