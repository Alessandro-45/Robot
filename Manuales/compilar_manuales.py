#!/usr/bin/env python3
"""
Compilador economico Markdown -> PDF para los manuales del Robot Borra-Pizarras.

Uso:
  python compilar_manuales.py
  python compilar_manuales.py --md MANUAL_DE_USUARIO.md --pdf MANUAL_DE_USUARIO.pdf

Caracteristicas:
- Parseo Markdown con mistune (tablas, listas, tareas, bloques de codigo) y Pygments.
- Bloques de alerta estilo GitHub ([!CAUTION], [!WARNING], [!IMPORTANT], [!TIP], [!NOTE]).
- Portada con espacio superior reservado para membrete institucional (28 mm) y
  margen superior de 30 mm en paginas interiores para membrete/encabezado impreso.
  Si existe Manuales/assets/membrete.png (.jpg/.svg), lo incrusta automaticamente.
- Manejo inteligente de fotos pendientes: si un <img> apunta a una ruta que aun no
  existe en disco (por ejemplo fotos/foto_general_robot.jpg), genera un recuadro
  tecnico de espacio reservado con su descripcion y ruta esperada.
- Generacion local 100 % offline usando Microsoft Edge Headless (--print-to-pdf) con
  perfil temporal aislado para no interferir con sesiones abiertas del navegador.
"""

from __future__ import annotations

import argparse
import base64
import html as html_lib
import mimetypes
import os
import re
import subprocess
import sys
import tempfile
import unicodedata
from pathlib import Path
from typing import Optional

import mistune
from pygments import highlight
from pygments.formatters import HtmlFormatter
from pygments.lexers import TextLexer, get_lexer_by_name

BASE_DIR = Path(__file__).resolve().parent
ASSETS_DIR = BASE_DIR / "assets"

EDGE_CANDIDATES = [
    r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe",
    r"C:\Program Files\Microsoft\Edge\Application\msedge.exe",
    r"C:\Program Files\Google\Chrome\Application\chrome.exe",
    "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge",
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    "/Applications/Brave Browser.app/Contents/MacOS/Brave Browser",
    "/Applications/Chromium.app/Contents/MacOS/Chromium",
]


def find_browser() -> Optional[str]:
    for path in EDGE_CANDIDATES:
        if os.path.isfile(path):
            return path
    return None


WKPDF_OBJC = r"""
#import <AppKit/AppKit.h>
#import <WebKit/WebKit.h>

@interface Loader : NSObject <WKNavigationDelegate>
@property (strong) WKWebView *webView;
@property (strong) NSString *outPath;
@end

@implementation Loader
- (void)webView:(WKWebView *)webView didFinishNavigation:(WKNavigation *)navigation {
    dispatch_after(dispatch_time(DISPATCH_TIME_NOW, (int64_t)(1.2 * NSEC_PER_SEC)), dispatch_get_main_queue(), ^{
        NSMutableDictionary *dict = [[NSPrintInfo sharedPrintInfo].dictionary mutableCopy];
        dict[NSPrintJobDisposition] = NSPrintSaveJob;
        dict[NSPrintJobSavingURL] = [NSURL fileURLWithPath:self.outPath];
        NSPrintInfo *pi = [[NSPrintInfo alloc] initWithDictionary:dict];
        pi.paperSize = NSMakeSize(612.0, 792.0); // US Letter
        pi.topMargin = 48.0; pi.bottomMargin = 48.0;
        pi.leftMargin = 48.0; pi.rightMargin = 48.0;
        pi.horizontalPagination = NSPrintingPaginationModeFit;
        pi.verticalPagination = NSPrintingPaginationModeAutomatic;
        NSPrintOperation *op = [webView printOperationWithPrintInfo:pi];
        op.showsPrintPanel = NO;
        op.showsProgressPanel = NO;
        [op runOperationModalForWindow:[[NSWindow alloc] init]
                              delegate:self
                        didRunSelector:@selector(printOperationDidRun:success:contextInfo:)
                           contextInfo:NULL];
    });
}
- (void)printOperationDidRun:(NSPrintOperation *)op success:(BOOL)success contextInfo:(void *)ctx {
    exit(success ? 0 : 2);
}
@end

int main(int argc, const char *argv[]) {
    @autoreleasepool {
        if (argc < 3) return 1;
        [NSApplication sharedApplication];
        [NSApp setActivationPolicy:NSApplicationActivationPolicyAccessory];
        WKWebViewConfiguration *cfg = [[WKWebViewConfiguration alloc] init];
        @try {
            [cfg.preferences setValue:@YES forKey:@"shouldPrintBackgrounds"];
        } @catch (NSException *e) {}
        WKWebView *wv = [[WKWebView alloc] initWithFrame:NSMakeRect(0, 0, 816, 1056) configuration:cfg];
        Loader *loader = [[Loader alloc] init];
        loader.webView = wv;
        loader.outPath = [NSString stringWithUTF8String:argv[2]];
        wv.navigationDelegate = loader;
        NSURL *htmlURL = [NSURL fileURLWithPath:[NSString stringWithUTF8String:argv[1]]];
        [wv loadFileURL:htmlURL allowingReadAccessToURL:[htmlURL URLByDeletingLastPathComponent]];
        [NSApp run];
    }
    return 0;
}
"""


def render_pdf_macos_webkit(html_path: Path, pdf_path: Path) -> None:
    bin_path = Path("/tmp/compilar_manuales_wkpdf")
    if not bin_path.is_file():
        src_path = Path("/tmp/compilar_manuales_wkpdf.m")
        src_path.write_text(WKPDF_OBJC, encoding="utf-8")
        c_res = subprocess.run(
            ["clang", "-fobjc-arc", "-framework", "AppKit", "-framework", "WebKit", str(src_path), "-o", str(bin_path)],
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
            text=True,
        )
        if c_res.returncode != 0:
            raise RuntimeError(f"No se pudo compilar helper WebKit en macOS: {c_res.stderr}")
    res = subprocess.run(
        [str(bin_path), str(html_path.resolve()), str(pdf_path.resolve())],
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
        text=True,
        timeout=90,
    )
    if res.returncode != 0 or not pdf_path.is_file():
        raise RuntimeError(f"Fallo WebKit PDF ({res.returncode}): {res.stderr}")


def find_membrete() -> Optional[Path]:
    for ext in ("png", "jpg", "jpeg", "svg"):
        candidate = ASSETS_DIR / f"membrete.{ext}"
        if candidate.is_file():
            return candidate
    return None


def file_to_data_uri(path: Path) -> str:
    mime, _ = mimetypes.guess_type(str(path))
    if not mime:
        mime = "image/svg+xml" if path.suffix.lower() == ".svg" else "application/octet-stream"
    data = path.read_bytes()
    b64 = base64.b64encode(data).decode("ascii")
    return f"data:{mime};base64,{b64}"


def slugify(text: str) -> str:
    clean = re.sub(r"<[^>]+>", "", text)
    clean = html_lib.unescape(clean)
    norm = unicodedata.normalize("NFKD", clean)
    ascii_txt = "".join(c for c in norm if not unicodedata.combining(c))
    slug = re.sub(r"[^a-zA-Z0-9]+", "-", ascii_txt.lower()).strip("-")
    return slug or "seccion"


class ManualRenderer(mistune.HTMLRenderer):
    def __init__(self, doc_dir: Path):
        super().__init__(escape=False)
        self.doc_dir = doc_dir
        self.toc: list[tuple[int, str, str]] = []
        self._slug_counts: dict[str, int] = {}

    def heading(self, text: str, level: int, **attrs) -> str:
        base_id = slugify(text)
        count = self._slug_counts.get(base_id, 0)
        self._slug_counts[base_id] = count + 1
        hid = f"{base_id}-{count}" if count > 0 else base_id
        if level in (2, 3):
            plain_title = html_lib.unescape(re.sub(r"<[^>]+>", "", text))
            self.toc.append((level, plain_title, hid))
        return f'<h{level} id="{hid}">{text}</h{level}>\n'

    def block_code(self, code: str, info: Optional[str] = None) -> str:
        lang = (info or "").strip().split()[0] if info else ""
        try:
            lexer = get_lexer_by_name(lang) if lang else TextLexer()
        except Exception:
            lexer = TextLexer()
        formatter = HtmlFormatter(nowrap=False, cssclass="highlight")
        return highlight(code, lexer, formatter)

    def block_quote(self, text: str) -> str:
        m = re.match(
            r"^\s*<p>\s*\[!(CAUTION|WARNING|IMPORTANT|TIP|NOTE)\]\s*(?:<br\s*/?>|\n)?",
            text,
            flags=re.IGNORECASE,
        )
        if m:
            kind = m.group(1).upper()
            labels = {
                "CAUTION": ("PELIGRO / PRECAUCIÓN", "alert-caution"),
                "WARNING": ("ADVERTENCIA", "alert-warning"),
                "IMPORTANT": ("IMPORTANTE", "alert-important"),
                "TIP": ("RECOMENDACIÓN", "alert-tip"),
                "NOTE": ("NOTA TÉCNICA", "alert-note"),
            }
            title, css_cls = labels[kind]
            body = text[m.end() :]
            body = "<p>" + body if not body.lstrip().startswith("<") else body
            return (
                f'<div class="alert {css_cls}">'
                f'<div class="alert-title">{title}</div>'
                f'<div class="alert-body">{body}</div>'
                f"</div>\n"
            )
        return f"<blockquote>\n{text}</blockquote>\n"

    def image(self, text: str, url: str, title: Optional[str] = None) -> str:
        alt = html_lib.escape(text or "")
        # Resolver ruta relativa al documento
        if url.startswith(("http://", "https://", "data:")):
            img_src = url
            exists = True
        else:
            target = (self.doc_dir / url).resolve()
            exists = target.is_file()
            img_src = target.as_uri() if exists else ""

        if not exists:
            rel_show = html_lib.escape(url)
            return (
                f'<figure class="photo-placeholder">'
                f'<div class="placeholder-box">'
                f'<div class="placeholder-badge">ESPACIO RESERVADO PARA FOTOGRAFÍA / PLANO</div>'
                f'<div class="placeholder-desc">{alt or "Imagen pendiente de incorporar"}</div>'
                f'<div class="placeholder-path">Archivo esperado: <code>{rel_show}</code></div>'
                f"</div>"
                f'<figcaption>{alt}</figcaption>'
                f"</figure>\n"
            )

        extra_cls = "fig-wide" if (title and "wide" in title.lower()) else ""
        if title and "app" in title.lower():
            extra_cls += " fig-app"
        if title and "schema" in title.lower():
            extra_cls += " fig-schema"

        cap = f"<figcaption>{alt}</figcaption>" if alt else ""
        return (
            f'<figure class="fig {extra_cls.strip()}">'
            f'<img src="{img_src}" alt="{alt}" />'
            f"{cap}"
            f"</figure>\n"
        )


def extract_frontmatter(md_text: str) -> tuple[dict[str, str], str]:
    meta: dict[str, str] = {}
    if md_text.startswith("---\n") or md_text.startswith("---\r\n"):
        lines = md_text.splitlines()
        end_idx = None
        for idx in range(1, len(lines)):
            if lines[idx].strip() == "---":
                end_idx = idx
                break
        if end_idx is not None:
            for line in lines[1:end_idx]:
                if ":" in line:
                    k, v = line.split(":", 1)
                    meta[k.strip().lower()] = v.strip().strip('"').strip("'")
            body = "\n".join(lines[end_idx + 1 :])
            return meta, body
    return meta, md_text


def build_toc_html(toc: list[tuple[int, str, str]]) -> str:
    if not toc:
        return ""
    items = []
    for level, title, hid in toc:
        cls = "toc-h2" if level == 2 else "toc-h3"
        items.append(f'<li class="{cls}"><a href="#{hid}">{html_lib.escape(title)}</a></li>')
    return (
        '<section class="toc-page">'
        '<h2 class="toc-heading">Contenido del Documento</h2>'
        f'<ul class="toc-list">{"".join(items)}</ul>'
        '</section><div class="page-break"></div>'
    )


def build_cover_html(meta: dict[str, str], membrete: Optional[Path]) -> str:
    titulo = html_lib.escape(meta.get("titulo", "Manual del Robot Borra-Pizarras"))
    subtitulo = html_lib.escape(
        meta.get("subtitulo", "Sistema Automático Limpiador y Escáner de Pizarras Acrílicas")
    )
    tipo = html_lib.escape(meta.get("tipo", "DOCUMENTO OFICIAL"))
    proyecto = html_lib.escape(
        meta.get(
            "proyecto",
            "Diseño de un Limpiador y Escáner Robótico de Pizarras (Acta/Contrato 239-2024)",
        )
    )
    programa = html_lib.escape(
        meta.get(
            "programa",
            "Gran Misión Ciencia, Tecnología e Innovación Dr. Humberto Fernández Morán",
        )
    )
    responsable = html_lib.escape(
        meta.get("responsable", "Prof. Yosly Caridad Hernández Bieliukas")
    )
    version = html_lib.escape(meta.get("version", "1.0"))
    fecha = html_lib.escape(meta.get("fecha", "Diciembre 2026"))
    audiencia = html_lib.escape(meta.get("audiencia", "Personal académico y técnico"))

    if membrete is not None:
        membrete_html = (
            f'<div class="cover-letterhead has-image">'
            f'<img src="{file_to_data_uri(membrete)}" alt="Membrete Institucional" />'
            f"</div>"
        )
        footer_note = (
            "Documento generado desde repositorio técnico oficial · "
            "Espacio superior reservado en páginas interiores (30 mm) para membrete impreso"
        )
    else:
        membrete_html = '<div class="cover-letterhead" style="min-height: 10mm;"></div>'
        footer_note = "Documento generado desde repositorio técnico oficial"

    return f"""
    <section class="cover-page">
      {membrete_html}
      <div class="cover-center">
        <div class="cover-badge">{tipo}</div>
        <h1 class="cover-title">{titulo}</h1>
        <p class="cover-subtitle">{subtitulo}</p>
        <div class="cover-rule"></div>
        <table class="cover-meta">
          <tr><th>Proyecto</th><td>{proyecto}</td></tr>
          <tr><th>Programa</th><td>{programa}</td></tr>
          <tr><th>Responsable Técnico</th><td>{responsable}</td></tr>
          <tr><th>Dirigido a</th><td>{audiencia}</td></tr>
          <tr><th>Versión / Fecha</th><td>Rev. {version} · {fecha}</td></tr>
        </table>
      </div>
      <div class="cover-footer">
        <div>{footer_note}</div>
      </div>
    </section>
    <div class="page-break"></div>
    """


def build_css(membrete: Optional[Path], doc_title: str) -> str:
    pygments_css = HtmlFormatter(style="default").get_style_defs(".highlight")
    top_center_rule = ""
    if membrete is not None:
        uri = file_to_data_uri(membrete)
        top_center_rule = (
            f'content: ""; '
            f'background-image: url("{uri}"); '
            f"background-size: contain; "
            f"background-repeat: no-repeat; "
            f"background-position: center; "
            f"width: 170mm; height: 22mm;"
        )
    else:
        top_center_rule = 'content: "";'

    safe_title = doc_title.replace('"', "'")
    return f"""
@page {{
  size: letter;
  margin: 30mm 18mm 20mm 18mm;
  @top-center {{
    {top_center_rule}
  }}
  @bottom-left {{
    content: "{safe_title}";
    font-family: 'Segoe UI', Arial, sans-serif;
    font-size: 8pt;
    color: #64748B;
  }}
  @bottom-right {{
    content: "Página " counter(page) " de " counter(pages);
    font-family: 'Segoe UI', Arial, sans-serif;
    font-size: 8pt;
    color: #475569;
    font-weight: 600;
  }}
}}
@page :first {{
  margin: 14mm 18mm 16mm 18mm;
  @top-center {{ content: none; }}
  @bottom-left {{ content: none; }}
  @bottom-right {{ content: none; }}
}}

* {{ box-sizing: border-box; }}
html, body {{
  font-family: 'Segoe UI', system-ui, -apple-system, Arial, sans-serif;
  font-size: 10pt;
  line-height: 1.5;
  color: #1E293B;
  margin: 0;
  padding: 0;
  -webkit-print-color-adjust: exact;
  print-color-adjust: exact;
}}

.page-break {{ page-break-after: always; break-after: page; }}

/* Portada */
.cover-page {{
  min-height: 222mm;
  display: flex;
  flex-direction: column;
  justify-content: space-between;
}}
.cover-letterhead {{
  width: 100%;
  min-height: 30mm;
  display: flex;
  align-items: center;
  justify-content: center;
  margin-bottom: 12mm;
}}
.cover-letterhead.empty-slot {{
  border: 1.2pt dashed #CBD5E1;
  border-radius: 6px;
  color: #94A3B8;
  font-size: 8.5pt;
  letter-spacing: 1px;
  font-weight: 600;
  background: #F8FAFC;
}}
.cover-letterhead.has-image img {{
  max-width: 100%;
  max-height: 32mm;
  object-fit: contain;
}}
.cover-center {{
  margin: auto 0;
  padding: 10mm 8mm;
  border-left: 4pt solid #0284C7;
  background: #F8FAFC;
  border-radius: 0 8px 8px 0;
}}
.cover-badge {{
  display: inline-block;
  background: #0F172A;
  color: #38BDF8;
  padding: 4pt 10pt;
  border-radius: 4px;
  font-size: 8.5pt;
  font-weight: 700;
  letter-spacing: 1px;
  margin-bottom: 8mm;
}}
.cover-title {{
  font-size: 22pt;
  line-height: 1.2;
  color: #0F172A;
  margin: 0 0 4mm 0;
  border: none;
  padding: 0;
}}
.cover-subtitle {{
  font-size: 12pt;
  color: #334155;
  margin: 0 0 6mm 0;
  font-weight: 500;
}}
.cover-rule {{
  height: 2pt;
  width: 45mm;
  background: #0284C7;
  margin-bottom: 8mm;
}}
.cover-meta {{
  width: 100%;
  border-collapse: collapse;
  font-size: 9.5pt;
}}
.cover-meta th {{
  width: 34%;
  text-align: left;
  padding: 5pt 8pt;
  color: #475569;
  font-weight: 700;
  border-bottom: 1px solid #E2E8F0;
  background: transparent;
}}
.cover-meta td {{
  padding: 5pt 8pt;
  color: #0F172A;
  border-bottom: 1px solid #E2E8F0;
}}
.cover-footer {{
  border-top: 1px solid #CBD5E1;
  padding-top: 4mm;
  font-size: 8pt;
  color: #64748B;
  text-align: center;
}}

/* Tabla de contenido */
.toc-heading {{
  font-size: 15pt;
  color: #0F172A;
  border-bottom: 2px solid #0284C7;
  padding-bottom: 3pt;
  margin-top: 0;
}}
.toc-list {{
  list-style: none;
  padding: 0;
  margin: 6mm 0;
}}
.toc-list li {{
  margin: 2.5pt 0;
  line-height: 1.35;
}}
.toc-h2 {{
  font-weight: 700;
  font-size: 10pt;
  margin-top: 6pt !important;
  color: #0F172A;
}}
.toc-h3 {{
  padding-left: 6mm;
  font-size: 9.2pt;
  color: #334155;
}}
.toc-list a {{
  color: inherit;
  text-decoration: none;
}}

/* Encabezados */
h1, h2, h3, h4 {{
  color: #0F172A;
  break-after: avoid;
  page-break-after: avoid;
}}
h2 {{
  font-size: 14pt;
  margin-top: 8mm;
  margin-bottom: 3mm;
  padding-bottom: 2pt;
  border-bottom: 1.5pt solid #0284C7;
}}
h3 {{
  font-size: 11.5pt;
  margin-top: 5mm;
  margin-bottom: 2mm;
  color: #0369A1;
}}
h4 {{
  font-size: 10.2pt;
  margin-top: 3.5mm;
  margin-bottom: 1.5mm;
  color: #1E293B;
}}

p {{ margin: 0 0 3mm 0; text-align: justify; }}
ul, ol {{ margin: 0 0 3mm 0; padding-left: 6mm; }}
li {{ margin-bottom: 1.5pt; }}
hr {{ border: none; border-top: 1px solid #CBD5E1; margin: 5mm 0; }}

/* Tablas */
table {{
  width: 100%;
  border-collapse: collapse;
  margin: 3.5mm 0 4.5mm 0;
  font-size: 8.8pt;
  break-inside: auto;
}}
thead {{ display: table-header-group; }}
tr {{ break-inside: avoid; page-break-inside: avoid; }}
th {{
  background: #0F172A;
  color: #FFFFFF;
  text-align: left;
  padding: 5pt 6pt;
  font-weight: 700;
  border: 1px solid #0F172A;
}}
td {{
  padding: 4.5pt 6pt;
  border: 1px solid #CBD5E1;
  vertical-align: top;
}}
tbody tr:nth-child(even) td {{
  background: #F8FAFC;
}}

/* Codigo */
code {{
  font-family: Consolas, 'Courier New', monospace;
  font-size: 8.6pt;
  background: #F1F5F9;
  color: #0F172A;
  padding: 1pt 3pt;
  border-radius: 3px;
}}
.highlight {{
  background: #F8FAFC;
  border: 1px solid #CBD5E1;
  border-left: 3pt solid #0284C7;
  border-radius: 4px;
  padding: 6pt 8pt;
  margin: 3mm 0 4mm 0;
  overflow-x: hidden;
  break-inside: avoid;
}}
.highlight pre {{
  margin: 0;
  font-family: Consolas, 'Courier New', monospace;
  font-size: 8pt;
  line-height: 1.38;
  white-space: pre-wrap;
  word-break: break-word;
}}

/* Alertas */
.alert {{
  border-radius: 5px;
  padding: 6pt 9pt;
  margin: 3.5mm 0 4.5mm 0;
  border: 1px solid;
  border-left-width: 4pt;
  break-inside: avoid;
  page-break-inside: avoid;
}}
.alert-title {{
  font-size: 8.8pt;
  font-weight: 800;
  letter-spacing: 0.4px;
  margin-bottom: 2.5pt;
}}
.alert-body p:last-child {{ margin-bottom: 0; }}
.alert-caution {{ background: #FEF2F2; border-color: #EF4444; color: #7F1D1D; }}
.alert-caution .alert-title {{ color: #991B1B; }}
.alert-warning {{ background: #FFFBEB; border-color: #F59E0B; color: #78350F; }}
.alert-warning .alert-title {{ color: #92400E; }}
.alert-important {{ background: #EFF6FF; border-color: #0284C7; color: #0C4A6E; }}
.alert-important .alert-title {{ color: #075985; }}
.alert-tip {{ background: #F0FDF4; border-color: #22C55E; color: #14532D; }}
.alert-tip .alert-title {{ color: #166534; }}
.alert-note {{ background: #F8FAFC; border-color: #64748B; color: #334155; }}
.alert-note .alert-title {{ color: #0F172A; }}

blockquote {{
  border-left: 3pt solid #94A3B8;
  background: #F8FAFC;
  margin: 3mm 0;
  padding: 5pt 9pt;
  color: #334155;
}}
blockquote p:last-child {{ margin-bottom: 0; }}

/* Figuras y capturas */
.fig {{
  margin: 4mm auto 5mm auto;
  text-align: center;
  break-inside: avoid;
  page-break-inside: avoid;
}}
.fig img {{
  max-width: 100%;
  max-height: 118mm;
  height: auto;
  border: 1px solid #CBD5E1;
  border-radius: 5px;
  background: #FFFFFF;
}}
.fig.fig-app img {{
  max-height: 110mm;
  max-width: 56mm;
  border: 2px solid #1E293B;
  border-radius: 10px;
}}
.fig.fig-schema img {{
  max-height: 122mm;
  width: 100%;
}}
.fig figcaption, .photo-placeholder figcaption {{
  margin-top: 2.5mm;
  font-size: 8.5pt;
  color: #475569;
  font-style: italic;
  text-align: center;
}}

/* Recuadro de fotos pendientes */
.photo-placeholder {{
  margin: 4mm 0 5mm 0;
  break-inside: avoid;
  page-break-inside: avoid;
}}
.placeholder-box {{
  height: 54mm;
  border: 1.5pt dashed #64748B;
  border-radius: 6px;
  background: #F8FAFC;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  padding: 6mm;
  text-align: center;
  gap: 3mm;
}}
.placeholder-badge {{
  background: #E2E8F0;
  color: #0F172A;
  font-size: 8pt;
  font-weight: 800;
  padding: 2.5pt 8pt;
  border-radius: 3px;
  letter-spacing: 0.5px;
}}
.placeholder-desc {{
  font-size: 9.5pt;
  color: #334155;
  font-weight: 600;
  max-width: 140mm;
}}
.placeholder-path {{
  font-size: 8pt;
  color: #64748B;
}}

/* Cuadricula para 2 capturas lado a lado */
.app-row {{
  display: flex;
  gap: 6mm;
  justify-content: center;
  align-items: flex-start;
  margin: 3.5mm 0 4.5mm 0;
  break-inside: avoid;
  page-break-inside: avoid;
}}
.app-row .fig {{
  flex: 1;
  margin: 0;
}}
.app-row .fig img {{
  max-width: 58mm;
  max-height: 112mm;
}}

{pygments_css}
"""


def compile_markdown_to_pdf(md_path: Path, pdf_path: Path) -> None:
    if not md_path.is_file():
        raise FileNotFoundError(f"No existe el archivo Markdown: {md_path}")

    raw_text = md_path.read_text(encoding="utf-8")
    meta, md_body = extract_frontmatter(raw_text)

    renderer = ManualRenderer(md_path.parent)
    md_parser = mistune.create_markdown(
        renderer=renderer,
        plugins=["table", "strikethrough", "task_lists"],
    )
    body_html = md_parser(md_body)

    membrete = find_membrete()
    cover_html = build_cover_html(meta, membrete)
    toc_html = build_toc_html(renderer.toc)
    doc_title = meta.get("titulo_corto", meta.get("titulo", md_path.stem))
    css = build_css(membrete, doc_title)

    full_html = f"""<!DOCTYPE html>
<html lang="es">
<head>
<meta charset="utf-8" />
<title>{html_lib.escape(doc_title)}</title>
<style>{css}</style>
</head>
<body>
{cover_html}
{toc_html}
<main class="content">
{body_html}
</main>
</body>
</html>
"""

    browser = find_browser()
    pdf_path.parent.mkdir(parents=True, exist_ok=True)
    tmp_html = md_path.parent / f"._tmp_{md_path.stem}.html"
    tmp_html.write_text(full_html, encoding="utf-8")

    try:
        if browser is not None:
            with tempfile.TemporaryDirectory() as tmpdir:
                profile_dir = Path(tmpdir) / "edge_profile"
                profile_dir.mkdir(exist_ok=True)
                cmd = [
                    browser,
                    "--headless",
                    "--disable-gpu",
                    "--no-first-run",
                    "--no-pdf-header-footer",
                    f"--user-data-dir={profile_dir}",
                    f"--print-to-pdf={pdf_path.resolve()}",
                    tmp_html.resolve().as_uri(),
                ]
                res = subprocess.run(cmd, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True)
                if res.returncode != 0 or not pdf_path.is_file():
                    raise RuntimeError(
                        f"Fallo al generar PDF ({res.returncode}): {res.stderr}"
                    )
        elif sys.platform == "darwin":
            render_pdf_macos_webkit(tmp_html, pdf_path)
        else:
            raise FileNotFoundError(
                "No se encontro Microsoft Edge ni Google Chrome para compilar a PDF."
            )
    finally:
        if tmp_html.exists():
            tmp_html.unlink()

    size_kb = pdf_path.stat().st_size / 1024.0
    print(f"PDF compilado correctamente: {pdf_path} ({size_kb:.1f} KB)")


def main() -> None:
    parser = argparse.ArgumentParser(
        description="Compila manuales Markdown del robot borra-pizarras a PDF."
    )
    parser.add_argument("--md", type=Path, help="Ruta a un archivo .md especifico")
    parser.add_argument("--pdf", type=Path, help="Ruta de salida .pdf")
    args = parser.parse_args()

    if args.md:
        out = args.pdf if args.pdf else args.md.with_suffix(".pdf")
        compile_markdown_to_pdf(args.md.resolve(), out.resolve())
        return

    defaults = [
        (BASE_DIR / "INFORME_EJECUTIVO.md", BASE_DIR / "INFORME_EJECUTIVO.pdf"),
        (BASE_DIR / "MANUAL_DE_USUARIO.md", BASE_DIR / "MANUAL_DE_USUARIO.pdf"),
        (BASE_DIR / "MANUAL_TECNICO.md", BASE_DIR / "MANUAL_TECNICO.pdf"),
    ]
    for md_file, pdf_file in defaults:
        if md_file.is_file():
            compile_markdown_to_pdf(md_file, pdf_file)
        else:
            print(f"Omitido (no existe): {md_file}")


if __name__ == "__main__":
    main()
