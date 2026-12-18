#!/usr/bin/env python3
"""
Exportador Markdown -> DOCX editable para los documentos del Robot Borra-Pizarras.

Uso:
  python3 exportar_docx.py
  python3 exportar_docx.py --md INFORME_EJECUTIVO.md --docx INFORME_EJECUTIVO.docx

Características:
- Extrae el frontmatter YAML y genera un encabezado editable con tabla de metadatos
  (Proyecto, Programa, Responsable Técnico, Dirigido a, Versión/Fecha).
- Convierte gráficos .svg de assets/ a .png de alta resolución con qlmanage (macOS)
  o rsvg-convert (si está disponible) para embeberlos en Word sin advertencias.
- Reemplaza referencias a fotografías aún pendientes en fotos/ por bloques de texto
  claros y editables en Word.
- Convierte alertas estilo GitHub ([!NOTE], [!WARNING], [!CAUTION], [!IMPORTANT], [!TIP])
  en bloques de cita formateados.
"""

from __future__ import annotations

import argparse
import os
import re
import shutil
import subprocess
import tempfile
from pathlib import Path
from typing import Optional

BASE_DIR = Path(__file__).resolve().parent


def find_pandoc() -> str:
    for cand in (
        "/Users/neptaliramirez/.local/bin/pandoc",
        shutil.which("pandoc") or "",
    ):
        if cand and os.path.isfile(cand):
            return cand
    raise FileNotFoundError("No se encontro pandoc en el sistema.")


def extract_frontmatter(text: str) -> tuple[dict[str, str], str]:
    m = re.match(r"^---\s*\n(.*?)\n---\s*\n", text, flags=re.DOTALL)
    if not m:
        return {}, text
    meta: dict[str, str] = {}
    for line in m.group(1).splitlines():
        if ":" in line:
            k, v = line.split(":", 1)
            meta[k.strip()] = v.strip().strip('"').strip("'")
    return meta, text[m.end() :]


def convert_svgs_to_png(svg_dir: Path, out_dir: Path) -> dict[Path, Path]:
    mapping: dict[Path, Path] = {}
    if not svg_dir.is_dir():
        return mapping
    rsvg = shutil.which("rsvg-convert")
    ql = shutil.which("qlmanage")
    for svg in sorted(svg_dir.glob("*.svg")):
        png_out = out_dir / f"{svg.stem}.png"
        if rsvg:
            res = subprocess.run([rsvg, "-w", "2200", "-o", str(png_out), str(svg)],
                                 stdout=subprocess.PIPE, stderr=subprocess.PIPE)
            if res.returncode == 0 and png_out.is_file():
                mapping[svg.resolve()] = png_out
                continue
        if ql:
            res = subprocess.run([ql, "-t", "-s", "2200", "-o", str(out_dir), str(svg)],
                                 stdout=subprocess.PIPE, stderr=subprocess.PIPE)
            produced = out_dir / f"{svg.name}.png"
            if res.returncode == 0 and produced.is_file():
                produced.rename(png_out)
                mapping[svg.resolve()] = png_out
    return mapping


def build_header_markdown(meta: dict[str, str]) -> str:
    if not meta:
        return ""
    titulo = meta.get("titulo", "Documento del Proyecto")
    subtitulo = meta.get("subtitulo", "")
    tipo = meta.get("tipo", "")
    lines = []
    if tipo:
        lines.append(f"**{tipo}**\n")
    lines.append(f"# {titulo}\n")
    if subtitulo:
        lines.append(f"*{subtitulo}*\n")
    lines.append("| Campo | Detalle |")
    lines.append("|---|---|")
    for label, key in (
        ("Proyecto", "proyecto"),
        ("Programa", "programa"),
        ("Responsable Técnico", "responsable"),
        ("Dirigido a", "audiencia"),
    ):
        if key in meta:
            lines.append(f"| **{label}** | {meta[key]} |")
    ver = meta.get("version", "")
    fec = meta.get("fecha", "")
    if ver or fec:
        lines.append(f"| **Versión / Fecha** | Rev. {ver} · {fec} |")
    lines.append("\n---\n")
    return "\n".join(lines) + "\n"


def normalize_alerts(body: str) -> str:
    labels = {
        "CAUTION": "PELIGRO / PRECAUCIÓN",
        "WARNING": "ADVERTENCIA",
        "IMPORTANT": "IMPORTANTE",
        "TIP": "RECOMENDACIÓN",
        "NOTE": "NOTA TÉCNICA",
    }

    def repl(match: re.Match[str]) -> str:
        kind = match.group(1).upper()
        title = labels.get(kind, kind)
        return f"> **{title}:** "

    return re.sub(
        r"^>\s*\[!(CAUTION|WARNING|IMPORTANT|TIP|NOTE)\]\s*\n>\s*",
        repl,
        body,
        flags=re.IGNORECASE | re.MULTILINE,
    )


def resolve_image_ref(url: str, alt: str, doc_dir: Path, svg_map: dict[Path, Path]) -> str:
    clean_url = url.strip().split()[0].strip('"').strip("'")
    target = (doc_dir / clean_url).resolve()
    if target in svg_map:
        return f"![{alt}]({svg_map[target]})"
    if target.is_file():
        return f"![{alt}]({target})"
    desc = alt or "Imagen pendiente de incorporar"
    return f"> **[ESPACIO RESERVADO PARA IMAGEN: `{clean_url}`]** — *{desc}*"


def preprocess_markdown(raw_text: str, doc_dir: Path, svg_map: dict[Path, Path]) -> str:
    meta, body = extract_frontmatter(raw_text)
    header = build_header_markdown(meta)
    body = normalize_alerts(body)

    # Reemplazar bloques <figure ...><img ...><figcaption>...</figcaption></figure>
    fig_pattern = re.compile(
        r"<figure[^>]*>\s*<img\s+[^>]*src=[\"']([^\"']+)[\"'][^>]*?(?:alt=[\"']([^\"']*)[\"'][^>]*)?/?>\s*(?:<figcaption>(.*?)</figcaption>)?\s*</figure>",
        flags=re.DOTALL | re.IGNORECASE,
    )

    def fig_repl(m: re.Match[str]) -> str:
        src = m.group(1)
        alt = (m.group(3) or m.group(2) or "").strip()
        alt = re.sub(r"<[^>]+>", "", alt)
        return resolve_image_ref(src, alt, doc_dir, svg_map)

    body = fig_pattern.sub(fig_repl, body)

    # Reemplazar imagenes Markdown ![alt](url "opcional")
    img_pattern = re.compile(r'!\[([^\]]*)\]\(([^)\s]+)(?:\s+"[^"]*")?\)')

    def img_repl(m: re.Match[str]) -> str:
        alt = m.group(1).strip()
        src = m.group(2).strip()
        return resolve_image_ref(src, alt, doc_dir, svg_map)

    body = img_pattern.sub(img_repl, body)
    return header + body


def export_markdown_to_docx(md_path: Path, docx_path: Path, pandoc_bin: str) -> None:
    raw_text = md_path.read_text(encoding="utf-8")
    with tempfile.TemporaryDirectory() as tmpdir:
        tmp_path = Path(tmpdir)
        svg_map = convert_svgs_to_png(md_path.parent / "assets", tmp_path)
        processed = preprocess_markdown(raw_text, md_path.parent, svg_map)
        tmp_md = tmp_path / f"{md_path.stem}_editable.md"
        tmp_md.write_text(processed, encoding="utf-8")

        docx_path.parent.mkdir(parents=True, exist_ok=True)
        cmd = [
            pandoc_bin,
            str(tmp_md),
            "-f",
            "markdown+pipe_tables+strikeout+task_lists",
            "-t",
            "docx",
            "--toc",
            "--toc-depth=3",
            "--resource-path",
            f"{md_path.parent}:{tmp_path}",
            "-o",
            str(docx_path),
        ]
        res = subprocess.run(cmd, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True)
        if res.stderr.strip():
            print(res.stderr.strip())
        if res.returncode != 0 or not docx_path.is_file():
            raise RuntimeError(f"Fallo pandoc ({res.returncode}): {res.stderr}")

    size_kb = docx_path.stat().st_size / 1024.0
    print(f"DOCX exportado correctamente: {docx_path} ({size_kb:.1f} KB)")


def main() -> None:
    parser = argparse.ArgumentParser(
        description="Exporta documentos Markdown del robot borra-pizarras a DOCX editable."
    )
    parser.add_argument("--md", type=Path, help="Ruta a un archivo .md especifico")
    parser.add_argument("--docx", type=Path, help="Ruta de salida .docx")
    args = parser.parse_args()

    pandoc_bin = find_pandoc()
    if args.md:
        out = args.docx if args.docx else args.md.with_suffix(".docx")
        export_markdown_to_docx(args.md.resolve(), out.resolve(), pandoc_bin)
        return

    defaults = [
        (BASE_DIR / "INFORME_EJECUTIVO.md", BASE_DIR / "INFORME_EJECUTIVO.docx"),
        (BASE_DIR / "MANUAL_DE_USUARIO.md", BASE_DIR / "MANUAL_DE_USUARIO.docx"),
        (BASE_DIR / "MANUAL_TECNICO.md", BASE_DIR / "MANUAL_TECNICO.docx"),
    ]
    for md_file, docx_file in defaults:
        if md_file.is_file():
            export_markdown_to_docx(md_file, docx_file, pandoc_bin)
        else:
            print(f"Omitido (no existe): {md_file}")


if __name__ == "__main__":
    main()
