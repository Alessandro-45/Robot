#!/usr/bin/env python3
"""
Genera las vistas de interfaz de AppMovil (PNG de alta nitidez) y los diagramas
tecnicos vectoriales (SVG) en Robot/Manuales/assets/.
"""

import os
import subprocess
import tempfile
from pathlib import Path

ASSETS_DIR = Path(__file__).resolve().parent / "assets"

EDGE_CANDIDATES = [
    r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe",
    r"C:\Program Files\Microsoft\Edge\Application\msedge.exe",
    r"C:\Program Files\Google\Chrome\Application\chrome.exe",
]


def find_browser() -> str:
    for path in EDGE_CANDIDATES:
        if os.path.isfile(path):
            return path
    raise FileNotFoundError("No se encontro Microsoft Edge ni Chrome.")


# Paleta exacta de AppMovil/src/theme/colors.ts
BASE_CSS = """
* { box-sizing: border-box; margin: 0; padding: 0; }
html, body {
  width: 412px;
  height: 820px;
  background: #0B1220;
  color: #F1F5F9;
  font-family: 'Segoe UI', system-ui, -apple-system, sans-serif;
  overflow: hidden;
}
.phone {
  width: 412px;
  height: 820px;
  display: flex;
  flex-direction: column;
  background: #0B1220;
  border: 2px solid #1E293B;
}
.statusbar-os {
  height: 22px;
  background: #0E1626;
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 0 14px;
  font-size: 11px;
  color: #94A3B8;
  font-weight: 600;
}
.top-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  background: #131C2E;
  border-bottom: 1px solid #263552;
  padding: 8px 12px;
  gap: 10px;
}
.left-col { flex: 1; display: flex; flex-direction: column; gap: 4px; }
.badges-row { display: flex; align-items: center; gap: 8px; }
.pill {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 3px 8px;
  border-radius: 999px;
  border: 1px solid #22C55E;
  background: #0B1220;
  font-size: 11px;
  font-weight: 700;
  color: #F1F5F9;
}
.dot { width: 7px; height: 7px; border-radius: 50%; background: #22C55E; }
.coords-row {
  display: flex;
  align-items: center;
  gap: 5px;
  font-size: 12px;
  font-weight: 600;
}
.coord-mm { color: #94A3B8; font-size: 10px; font-weight: 400; }
.coord-sep { color: #263552; }
.sol-txt { font-size: 10px; font-weight: 700; color: #94A3B8; }
.stop-btn {
  background: #EF4444;
  border: 2px solid #FCA5A5;
  border-radius: 12px;
  padding: 12px 16px;
  min-width: 74px;
  text-align: center;
  color: #FFFFFF;
  font-weight: 900;
  font-size: 14px;
  letter-spacing: 0.8px;
}
.body {
  flex: 1;
  padding: 10px 12px;
  display: flex;
  flex-direction: column;
  gap: 10px;
  overflow: hidden;
}
.card {
  background: #131C2E;
  border-radius: 14px;
  border: 1px solid #263552;
  padding: 11px;
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.card-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
}
.card-title { color: #F1F5F9; font-size: 14px; font-weight: 700; }
.sub-text { color: #94A3B8; font-size: 11.5px; line-height: 1.38; }
.chip-row { display: flex; gap: 6px; }
.chip {
  padding: 5px 9px;
  border-radius: 8px;
  background: #0B1220;
  border: 1px solid #263552;
  color: #94A3B8;
  font-size: 11px;
  font-weight: 700;
}
.chip-active {
  border-color: #38BDF8;
  background: #1B273E;
  color: #38BDF8;
}
.btn-row { display: flex; gap: 8px; }
.btn {
  flex: 1;
  background: #1B273E;
  border: 1px solid #263552;
  border-radius: 10px;
  padding: 9px 8px;
  text-align: center;
  color: #F1F5F9;
  font-size: 11.5px;
  font-weight: 700;
}
.btn-primary {
  flex: 1;
  background: #0284C7;
  border-radius: 10px;
  padding: 10px 8px;
  text-align: center;
  color: #FFFFFF;
  font-size: 12px;
  font-weight: 700;
}
.btn-purple {
  flex: 1;
  background: #7E22CE;
  border-radius: 10px;
  padding: 11px 8px;
  text-align: center;
  color: #FFFFFF;
  font-size: 12px;
  font-weight: 700;
}
.btn-accent {
  background: #22C55E;
  border-radius: 10px;
  padding: 11px 8px;
  text-align: center;
  color: #052E16;
  font-size: 12.5px;
  font-weight: 800;
}
.tab-bar {
  display: flex;
  background: #131C2E;
  border-top: 1px solid #263552;
  padding: 6px;
  gap: 6px;
}
.tab-item {
  flex: 1;
  text-align: center;
  padding: 6px 2px;
  border-radius: 10px;
}
.tab-active {
  background: #1B273E;
  border: 1px solid #0284C7;
}
.tab-label { font-size: 12px; font-weight: 800; color: #94A3B8; }
.tab-active .tab-label { color: #38BDF8; }
.tab-sub { font-size: 9px; color: #94A3B8; }
.tab-active .tab-sub { color: #F1F5F9; }
"""


def wrap_screen(
    body_html: str,
    active_tab: str,
    conn_text: str = "ESP32 WiFi",
    conn_color: str = "#22C55E",
    state_text: str = "LISTO",
    state_color: str = "#22C55E",
    x_mm: int = 420,
    y_mm: int = 310,
    sol_down: bool = False,
) -> str:
    tabs = [
        ("control", "Control", "Joystick"),
        ("map", "Pizarra", "Mapa / Borrar"),
        ("scanner", "Escáner", "Escáner / Drive"),
        ("settings", "Ajustes", "Conexión"),
    ]
    tab_html = []
    for tid, short, label in tabs:
        cls = "tab-item tab-active" if tid == active_tab else "tab-item"
        tab_html.append(
            f'<div class="{cls}"><div class="tab-label">{short}</div>'
            f'<div class="tab-sub">{label}</div></div>'
        )
    sol_label = "BORRADOR ABAJO" if sol_down else "ARRIBA"
    sol_col = "#F59E0B" if sol_down else "#94A3B8"
    return f"""<!DOCTYPE html>
<html lang="es"><head><meta charset="utf-8"><style>{BASE_CSS}</style></head>
<body>
<div class="phone">
  <div class="statusbar-os"><span>09:42</span><span>WiFi · 92%</span></div>
  <div class="top-bar">
    <div class="left-col">
      <div class="badges-row">
        <span class="pill" style="border-color:{conn_color}"><span class="dot" style="background:{conn_color}"></span>{conn_text}</span>
        <span class="pill" style="border-color:{state_color}; color:{state_color}">{state_text}</span>
      </div>
      <div class="coords-row">
        <span>X: {x_mm/10:.1f} cm <span class="coord-mm">({x_mm} mm)</span></span>
        <span class="coord-sep">|</span>
        <span>Y: {y_mm/10:.1f} cm <span class="coord-mm">({y_mm} mm)</span></span>
        <span class="coord-sep">|</span>
        <span class="sol-txt" style="color:{sol_col}">{sol_label}</span>
      </div>
    </div>
    <div class="stop-btn">PARO</div>
  </div>
  <div class="body">{body_html}</div>
  <div class="tab-bar">{''.join(tab_html)}</div>
</div>
</body></html>"""


def build_control_html() -> str:
    body = """
    <div class="card">
      <div class="card-header">
        <span class="card-title">Movimiento Libre 360°</span>
        <div class="chip-row">
          <span class="chip chip-active">Libre</span>
          <span class="chip">Solo X</span>
          <span class="chip">Solo Y</span>
        </div>
      </div>
      <div style="display:flex; justify-content:center; padding:2px 0;">
        <div style="width:160px; height:160px; border-radius:50%; background:#0B1220; border:2px solid #263552; position:relative; display:flex; align-items:center; justify-content:center;">
          <div style="position:absolute; width:114px; height:114px; border-radius:50%; border:1px dashed #263552;"></div>
          <div style="position:absolute; width:144px; height:1px; background:#1B273E;"></div>
          <div style="position:absolute; height:144px; width:1px; background:#1B273E;"></div>
          <span style="position:absolute; top:5px; font-size:9.5px; font-weight:700; color:#94A3B8;">+Y</span>
          <span style="position:absolute; bottom:5px; font-size:9.5px; font-weight:700; color:#94A3B8;">-Y</span>
          <span style="position:absolute; left:7px; font-size:9.5px; font-weight:700; color:#94A3B8;">-X</span>
          <span style="position:absolute; right:7px; font-size:9.5px; font-weight:700; color:#94A3B8;">+X</span>
          <div style="width:54px; height:54px; border-radius:50%; background:#0284C7; border:3px solid #38BDF8; transform:translate(20px, -14px); box-shadow:0 4px 12px rgba(56,189,248,0.4);"></div>
        </div>
      </div>
      <div style="display:flex; align-items:center; justify-content:space-between;">
        <span style="color:#94A3B8; font-size:11px; font-weight:600;">Velocidad:</span>
        <div class="chip-row">
          <span class="chip">15 mm/s</span>
          <span class="chip">30 mm/s</span>
          <span class="chip chip-active">50 mm/s</span>
          <span class="chip">75 mm/s</span>
        </div>
      </div>
    </div>

    <div style="border-radius:12px; padding:9px 10px; border:2px solid #263552; background:#131C2E; text-align:center;">
      <div style="font-size:13px; font-weight:800; color:#F1F5F9;">BORRADOR ARRIBA (REPOSO)</div>
      <div style="font-size:10.5px; color:#94A3B8; margin-top:2px;">Toca para bajar el solenoide y borrar mientras conduces</div>
    </div>

    <div class="card" style="padding:9px 10px; gap:6px;">
      <span class="card-title">Desplazamiento Preciso</span>
      <div style="display:flex; gap:6px;">
        <div class="btn" style="padding:7px 4px;">-50 mm X</div><div class="btn" style="padding:7px 4px;">-10 mm X</div><div class="btn" style="padding:7px 4px;">+10 mm X</div><div class="btn" style="padding:7px 4px;">+50 mm X</div>
      </div>
      <div style="display:flex; gap:6px;">
        <div class="btn" style="padding:7px 4px;">-50 mm Y</div><div class="btn" style="padding:7px 4px;">-10 mm Y</div><div class="btn" style="padding:7px 4px;">+10 mm Y</div><div class="btn" style="padding:7px 4px;">+50 mm Y</div>
      </div>
    </div>

    <div class="card" style="padding:9px 10px; gap:6px;">
      <span class="card-title">Origen, Motores y Diagnóstico</span>
      <div class="btn-row">
        <div class="btn-primary" style="padding:8px;">Homing Automático</div>
        <div class="btn" style="padding:8px;">Fijar (0,0) Aquí</div>
      </div>
      <div class="btn-row">
        <div class="btn" style="border-color:#22C55E; padding:8px;">Liberar Motores (OFF)</div>
        <div class="btn" style="padding:8px;">Test SPI Drivers</div>
      </div>
      <div style="display:flex; flex-wrap:wrap; gap:5px;">
        <span class="pill" style="border-color:#94A3B8; font-size:9.5px;"><span class="dot" style="background:#94A3B8"></span>X Mín (D25)</span>
        <span class="pill" style="border-color:#94A3B8; font-size:9.5px;"><span class="dot" style="background:#94A3B8"></span>X Máx (D26)</span>
        <span class="pill" style="border-color:#94A3B8; font-size:9.5px;"><span class="dot" style="background:#94A3B8"></span>Y Mín (D14)</span>
        <span class="pill" style="border-color:#94A3B8; font-size:9.5px;"><span class="dot" style="background:#94A3B8"></span>Y Máx (D13)</span>
        <span class="pill" style="border-color:#22C55E; font-size:9.5px;"><span class="dot" style="background:#22C55E"></span>TMC5160 X</span>
        <span class="pill" style="border-color:#22C55E; font-size:9.5px;"><span class="dot" style="background:#22C55E"></span>TMC5160 Y</span>
      </div>
      <div style="font-size:10px; color:#94A3B8;">Mensaje ESP32: Listo. Esperando conexion de app</div>
    </div>
    """
    return wrap_screen(body, "control", x_mm=850, y_mm=350)


def build_map_html() -> str:
    body = """
    <div class="card">
      <div class="card-header">
        <span class="card-title">Pizarra (1.70 m × 0.70 m)</span>
        <div class="chip-row">
          <span class="chip chip-active">Dibujar Zona</span>
          <span class="chip">Ir a Punto</span>
        </div>
      </div>
      <div class="sub-text">Arrastra el dedo sobre la pizarra blanca para definir la zona a borrar.</div>
      <div style="background:#0B1220; border:1px solid #263552; border-radius:10px; padding:8px; display:flex; justify-content:center;">
        <svg width="348" height="143" viewBox="0 0 348 143">
          <rect x="0" y="0" width="348" height="143" rx="4" fill="#F8FAFC"/>
          <g stroke="#CBD5E1" stroke-width="1">
            <line x1="40" y1="0" x2="40" y2="143"/><line x1="80" y1="0" x2="80" y2="143"/>
            <line x1="120" y1="0" x2="120" y2="143"/><line x1="160" y1="0" x2="160" y2="143"/>
            <line x1="200" y1="0" x2="200" y2="143"/><line x1="240" y1="0" x2="240" y2="143"/>
            <line x1="280" y1="0" x2="280" y2="143"/><line x1="320" y1="0" x2="320" y2="143"/>
            <line x1="0" y1="36" x2="348" y2="36"/><line x1="0" y1="72" x2="348" y2="72"/><line x1="0" y1="108" x2="348" y2="108"/>
          </g>
          <rect x="62" y="18" width="208" height="106" fill="rgba(56,189,248,0.22)" stroke="#0284C7" stroke-width="2"/>
          <polyline points="62,120 270,120 270,103 62,103 62,86 270,86 270,69 62,69 62,52 270,52 270,35 62,35 62,18 270,18"
                    fill="none" stroke="rgba(168,85,247,0.75)" stroke-width="1.6" stroke-dasharray="4,3"/>
          <circle cx="195" cy="52" r="8" fill="#F59E0B" stroke="#0F172A" stroke-width="2"/>
        </svg>
      </div>
      <div style="text-align:center; color:#94A3B8; font-size:11px;">Zona: X [30–132 cm] · Y [10–61 cm] · Paso: 3.5 cm</div>
      <div style="display:flex; gap:6px;">
        <div class="btn">Completa</div><div class="btn">Mitad Izq.</div><div class="btn">Mitad Der.</div><div class="btn">Centro</div>
      </div>
    </div>

    <div class="card">
      <span class="card-title">Rutinas Automáticas de Borrado</span>
      <div style="background:#0B1220; border:1px solid #A855F7; border-radius:10px; padding:10px; display:flex; flex-direction:column; gap:8px;">
        <div style="height:10px; border-radius:5px; background:#1B273E; overflow:hidden;">
          <div style="width:65%; height:100%; background:#A855F7;"></div>
        </div>
        <div style="text-align:center; font-size:12px; font-weight:700;">Borrando en zigzag: 65%</div>
        <div class="btn-row">
          <div class="btn" style="background:#B45309; border:none;">Pausar</div>
          <div class="btn" style="background:#B91C1C; border:none;">Cancelar Borrado</div>
        </div>
      </div>
      <div class="btn-primary">Borrar Zona Seleccionada</div>
      <div class="btn-purple">Borrado Completo (1.7 × 0.7 m)</div>
      <div class="btn">Ir a Origen (Homing 0,0)</div>
    </div>
    """
    return wrap_screen(
        body, "map", state_text="BORRANDO 65%", state_color="#A855F7", x_mm=950, y_mm=445, sol_down=True
    )


def build_scanner_html() -> str:
    body = """
    <div style="background:#451A03; border:1px solid #F59E0B; border-radius:12px; padding:10px; display:flex; flex-direction:column; gap:8px;">
      <div style="font-size:11.5px; font-weight:600; color:#FDE68A;">
        Borrado en espera: escanea la pizarra, guárdala y luego inicia el borrado.
      </div>
      <div class="btn-row">
        <div class="btn" style="background:#22C55E; color:#052E16; border:none;">Iniciar Borrado Ahora</div>
        <div class="btn" style="background:#1B273E; flex:0.6;">Descartar</div>
      </div>
    </div>

    <div class="card">
      <span class="card-title">Escáner de Pizarra Acrílica</span>
      <div class="sub-text">
        Captura la pizarra, ajusta las 4 esquinas para enderezar la perspectiva y elimina reflejos y sombras antes de compartir.
      </div>
      <div class="btn-row">
        <div class="btn-primary">Abrir Cámara</div>
        <div class="btn">Desde Galería</div>
      </div>
    </div>

    <div class="card" style="flex:1;">
      <div class="card-header">
        <div>
          <div class="card-title">Física II</div>
          <div style="font-size:11px; color:#94A3B8;">Ecuaciones de Maxwell · 2 pizarras</div>
        </div>
        <span class="chip chip-active">+ Nueva Clase</span>
      </div>

      <div style="display:flex; gap:6px; overflow:hidden;">
        <span class="chip chip-active">Física II (2)</span>
        <span class="chip">Cálculo III (1)</span>
      </div>

      <div style="display:flex; gap:8px;">
        <div style="flex:1; background:#0B1220; border:1px solid #263552; border-radius:10px; padding:7px;">
          <div style="background:#FFFFFF; border-radius:6px; height:88px; padding:8px; color:#0F172A; font-size:9px; font-family:monospace;">
            <div style="color:#1D4ED8; font-weight:700;">Ley de Gauss:</div>
            <div>∇ · E = ρ / ε₀</div>
            <div style="color:#B91C1C; font-weight:700; margin-top:4px;">Faraday:</div>
            <div>∇ × E = -∂B/∂t</div>
          </div>
          <div style="display:flex; justify-content:space-between; margin-top:5px; font-size:10.5px;">
            <span style="font-weight:700;">Pizarra 1 (Limpia)</span>
            <span style="color:#EF4444; font-weight:700;">Quitar</span>
          </div>
        </div>
        <div style="flex:1; background:#0B1220; border:1px solid #263552; border-radius:10px; padding:7px;">
          <div style="background:#FFFFFF; border-radius:6px; height:88px; padding:8px; color:#0F172A; font-size:9px; font-family:monospace;">
            <div style="color:#15803D; font-weight:700;">Ampère-Maxwell:</div>
            <div>∇ × B = μ₀J + μ₀ε₀∂E/∂t</div>
            <div style="margin-top:6px; border-top:1px dashed #64748B; padding-top:3px;">c = 1/√(μ₀ε₀)</div>
          </div>
          <div style="display:flex; justify-content:space-between; margin-top:5px; font-size:10.5px;">
            <span style="font-weight:700;">Pizarra 2 (Limpia)</span>
            <span style="color:#EF4444; font-weight:700;">Quitar</span>
          </div>
        </div>
      </div>

      <div class="btn-accent" style="margin-top:auto;">Exportar PDF y Compartir en Google Drive</div>
    </div>
    """
    return wrap_screen(body, "scanner", x_mm=0, y_mm=0)


def build_recorte_html() -> str:
    return f"""<!DOCTYPE html>
<html lang="es"><head><meta charset="utf-8"><style>{BASE_CSS}</style></head>
<body>
<div class="phone">
  <div class="statusbar-os"><span>09:43</span><span>WiFi · 92%</span></div>
  <div style="display:flex; justify-content:space-between; align-items:center; padding:10px 14px; background:#131C2E; border-bottom:1px solid #263552;">
    <span style="color:#94A3B8; font-size:13px; font-weight:700;">Cancelar</span>
    <span style="color:#F1F5F9; font-size:14px; font-weight:800;">Recortar Pizarra</span>
    <span style="background:#0284C7; color:#fff; padding:5px 11px; border-radius:8px; font-size:12px; font-weight:700;">Procesar</span>
  </div>
  <div style="flex:1; background:#0B1220; display:flex; align-items:center; justify-content:center; padding:14px; position:relative;">
    <svg width="376" height="470" viewBox="0 0 376 470">
      <rect x="0" y="0" width="376" height="470" rx="8" fill="#1E293B"/>
      <!-- Fondo aula con perspectiva -->
      <polygon points="30,115 352,92 342,358 22,334" fill="#F1F5F9"/>
      <text x="56" y="155" fill="#1D4ED8" font-size="16" font-weight="bold" font-family="Segoe UI">1) Ecuación de Onda:</text>
      <text x="64" y="185" fill="#0F172A" font-size="15" font-family="Consolas">∂²u/∂t² = c² ∇²u</text>
      <text x="58" y="235" fill="#B91C1C" font-size="15" font-weight="bold" font-family="Segoe UI">2) Cinemática Robot:</text>
      <text x="66" y="265" fill="#0F172A" font-size="14" font-family="Consolas">160 pasos/mm (GT2-20T)</text>
      <text x="66" y="295" fill="#15803D" font-size="14" font-family="Consolas">Área: 1700 × 700 mm</text>
      <!-- Sombreado exterior -->
      <path d="M0,0 H376 V470 H0 Z M30,115 L22,334 L342,358 L352,92 Z" fill="rgba(11,18,32,0.55)" fill-rule="evenodd"/>
      <!-- Poligono y manejadores -->
      <polygon points="30,115 352,92 342,358 22,334" fill="none" stroke="#38BDF8" stroke-width="3"/>
      <circle cx="30" cy="115" r="12" fill="#38BDF8" stroke="#FFFFFF" stroke-width="3"/>
      <circle cx="352" cy="92" r="12" fill="#38BDF8" stroke="#FFFFFF" stroke-width="3"/>
      <circle cx="342" cy="358" r="12" fill="#22C55E" stroke="#FFFFFF" stroke-width="3"/>
      <circle cx="22" cy="334" r="12" fill="#38BDF8" stroke="#FFFFFF" stroke-width="3"/>
    </svg>
  </div>
  <div style="text-align:center; font-size:12px; color:#94A3B8; padding:6px;">Arrastra las 4 esquinas azules al borde de la pizarra</div>
  <div style="background:#131C2E; border-top:1px solid #263552; padding:12px; display:flex; flex-direction:column; gap:10px;">
    <div style="font-size:12px; color:#94A3B8; font-weight:700;">Paso 1: Ajusta las esquinas · Paso 2: Filtro Pizarra Limpia</div>
    <div class="btn-row">
      <div class="chip chip-active" style="flex:1; text-align:center; padding:8px;">Pizarra Limpia</div>
      <div class="chip" style="flex:1; text-align:center; padding:8px;">Blanco y Negro</div>
      <div class="chip" style="flex:1; text-align:center; padding:8px;">Original</div>
    </div>
    <div class="btn-accent">Guardar Pizarra en la Clase</div>
  </div>
</div>
</body></html>"""


def build_settings_html() -> str:
    body = """
    <div class="card">
      <span class="card-title">Conexión con el Robot ESP32</span>
      <div style="display:flex; justify-content:space-between; align-items:center;">
        <div>
          <div style="font-size:12.5px; font-weight:600;">Modo Simulador Virtual</div>
          <div style="font-size:10.5px; color:#94A3B8;">Prueba Joystick, Mapa 2D y Escáner sin ESP32.</div>
        </div>
        <div style="width:42px; height:22px; border-radius:11px; background:#263552; position:relative;">
          <div style="width:18px; height:18px; border-radius:50%; background:#fff; position:absolute; top:2px; left:2px;"></div>
        </div>
      </div>
      <div style="background:#0B1220; border:1px solid #263552; border-radius:9px; padding:7px 10px; font-size:12.5px;">192.168.4.1</div>
      <div class="btn-row">
        <div class="chip chip-active" style="flex:1; text-align:center;">AP: 192.168.4.1</div>
        <div class="chip" style="flex:1; text-align:center; color:#38BDF8;">robotpizarra.local</div>
      </div>
      <div class="btn-primary">Reconectar ESP32</div>
    </div>

    <div class="card">
      <span class="card-title">Red WiFi para usar Google Drive en el Aula</span>
      <div class="sub-text">Activa el Hotspot de tu teléfono e ingresa sus datos aquí para controlar el robot y subir PDFs a Google Drive al mismo tiempo.</div>
      <div style="background:#0B1220; border:1px solid #263552; border-radius:9px; padding:7px 10px; font-size:12px;">Hotspot_Docente</div>
      <div style="background:#0B1220; border:1px solid #263552; border-radius:9px; padding:7px 10px; font-size:12px; color:#94A3B8;">••••••••••••</div>
      <div class="btn-primary">Guardar Red WiFi en ESP32</div>
    </div>

    <div class="card">
      <div class="card-header">
        <span class="card-title">Calibración Mecánica y Flujo</span>
        <span style="color:#38BDF8; font-size:11.5px; font-weight:700;">Leer del Robot</span>
      </div>
      <div style="display:flex; justify-content:space-between; align-items:center;">
        <span style="font-size:12px; font-weight:600;">Sugerir escaneo antes de borrar</span>
        <div style="width:42px; height:22px; border-radius:11px; background:#0284C7; position:relative;">
          <div style="width:18px; height:18px; border-radius:50%; background:#fff; position:absolute; top:2px; right:2px;"></div>
        </div>
      </div>
      <div style="display:grid; grid-template-columns:1fr 1fr; gap:6px; font-size:11px;">
        <div style="background:#0B1220; border:1px solid #263552; border-radius:8px; padding:5px 8px;"><span style="color:#94A3B8;">Ancho X:</span> <b>1700 mm</b></div>
        <div style="background:#0B1220; border:1px solid #263552; border-radius:8px; padding:5px 8px;"><span style="color:#94A3B8;">Alto Y:</span> <b>700 mm</b></div>
        <div style="background:#0B1220; border:1px solid #263552; border-radius:8px; padding:5px 8px;"><span style="color:#94A3B8;">Pasos/mm:</span> <b>160</b></div>
        <div style="background:#0B1220; border:1px solid #263552; border-radius:8px; padding:5px 8px;"><span style="color:#94A3B8;">Paso Zigzag:</span> <b>35 mm</b></div>
        <div style="background:#0B1220; border:1px solid #263552; border-radius:8px; padding:5px 8px;"><span style="color:#94A3B8;">Vel. máx:</span> <b>50 mm/s</b></div>
        <div style="background:#0B1220; border:1px solid #263552; border-radius:8px; padding:5px 8px;"><span style="color:#94A3B8;">Corriente:</span> <b>400 mA</b></div>
      </div>
      <div class="btn-accent">Guardar Calibración en Robot</div>
    </div>
    """
    return wrap_screen(body, "settings")


def build_kinematics_svg() -> str:
    return """<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 920 460" font-family="Segoe UI, Arial, sans-serif">
  <defs>
    <marker id="arr" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
      <path d="M 0 1 L 10 5 L 0 9 z" fill="#0F172A"/>
    </marker>
    <marker id="arrBlue" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
      <path d="M 0 1 L 10 5 L 0 9 z" fill="#0284C7"/>
    </marker>
  </defs>
  <rect width="920" height="460" fill="#FFFFFF"/>

  <!-- Titulo -->
  <text x="460" y="26" text-anchor="middle" font-size="16" font-weight="700" fill="#0F172A">
    Esquema Cinemático Cartesiano y Área Útil de Trabajo (1.70 m × 0.70 m)
  </text>

  <!-- Marco estructural -->
  <rect x="90" y="65" width="740" height="310" rx="8" fill="#E2E8F0" stroke="#334155" stroke-width="3"/>
  <!-- Pizarra acrilica -->
  <rect x="115" y="90" width="690" height="260" rx="4" fill="#F8FAFC" stroke="#64748B" stroke-width="1.5"/>

  <!-- Cuadricula suave -->
  <g stroke="#E2E8F0" stroke-width="1">
    <line x1="230" y1="90" x2="230" y2="350"/><line x1="345" y1="90" x2="345" y2="350"/>
    <line x1="460" y1="90" x2="460" y2="350"/><line x1="575" y1="90" x2="575" y2="350"/>
    <line x1="690" y1="90" x2="690" y2="350"/>
    <line x1="115" y1="176" x2="805" y2="176"/><line x1="115" y1="263" x2="805" y2="263"/>
  </g>

  <!-- Correas GT2 -->
  <line x1="115" y1="77" x2="805" y2="77" stroke="#1E293B" stroke-width="3" stroke-dasharray="6,3"/>
  <line x1="115" y1="363" x2="805" y2="363" stroke="#1E293B" stroke-width="3" stroke-dasharray="6,3"/>

  <!-- Viga movil Y -->
  <rect x="446" y="70" width="28" height="300" rx="4" fill="#CBD5E1" stroke="#475569" stroke-width="2"/>
  <line x1="460" y1="90" x2="460" y2="350" stroke="#0F172A" stroke-width="2" stroke-dasharray="5,3"/>

  <!-- Trayectoria Zigzag -->
  <polyline points="150,320 770,320 770,275 150,275 150,230 770,230 770,185 150,185 150,140 770,140"
            fill="none" stroke="#9333EA" stroke-width="2.2" stroke-dasharray="7,4" marker-end="url(#arr)"/>
  <text x="645" y="130" font-size="11" font-weight="700" fill="#7E22CE">Barrido Zigzag (paso 35 mm)</text>

  <!-- Carro con Solenoide y Borrador -->
  <rect x="430" y="160" width="60" height="54" rx="6" fill="#0284C7" stroke="#0F172A" stroke-width="2"/>
  <rect x="440" y="170" width="40" height="20" rx="3" fill="#F59E0B" stroke="#0F172A" stroke-width="1.2"/>
  <text x="460" y="184" text-anchor="middle" font-size="10" font-weight="700" fill="#0F172A">12V</text>
  <text x="460" y="205" text-anchor="middle" font-size="9.5" font-weight="700" fill="#FFFFFF">Borrador</text>
  <rect x="498" y="164" width="128" height="36" rx="4" fill="rgba(248,250,252,0.94)"/>
  <text x="504" y="179" font-size="11" font-weight="700" fill="#0F172A">Carro + Solenoide</text>
  <text x="504" y="194" font-size="10" fill="#475569">(Relé D32, activo LOW)</text>

  <!-- Motores y Poleas GT2-20T -->
  <rect x="52" y="346" width="46" height="40" rx="5" fill="#1E293B"/>
  <text x="75" y="364" text-anchor="middle" font-size="10" font-weight="700" fill="#FFFFFF">NEMA 17</text>
  <text x="75" y="378" text-anchor="middle" font-size="9" fill="#38BDF8">Motor X</text>
  <circle cx="105" cy="363" r="8" fill="#F59E0B" stroke="#0F172A" stroke-width="1.5"/>

  <rect x="437" y="42" width="46" height="30" rx="4" fill="#1E293B"/>
  <text x="460" y="61" text-anchor="middle" font-size="9.5" font-weight="700" fill="#38BDF8">Motor Y</text>

  <!-- Finales de carrera -->
  <rect x="115" y="336" width="16" height="14" rx="2" fill="#EF4444"/>
  <text x="136" y="346" font-size="10" font-weight="700" fill="#B91C1C">SW1 X_MIN (D25)</text>

  <rect x="789" y="336" width="16" height="14" rx="2" fill="#EF4444"/>
  <text x="688" y="346" font-size="10" font-weight="700" fill="#B91C1C">SW2 X_MAX (D26)</text>

  <rect x="452" y="336" width="16" height="14" rx="2" fill="#EF4444"/>
  <text x="474" y="346" font-size="10" font-weight="700" fill="#B91C1C">SW3 Y_MIN (D14)</text>

  <rect x="452" y="90" width="16" height="14" rx="2" fill="#EF4444"/>
  <text x="474" y="102" font-size="10" font-weight="700" fill="#B91C1C">SW4 Y_MAX (D13)</text>

  <!-- Origen (0,0) y Ejes -->
  <circle cx="115" cy="350" r="6" fill="#22C55E" stroke="#0F172A" stroke-width="1.5"/>
  <text x="125" y="332" font-size="11" font-weight="700" fill="#15803D">Origen (0, 0) mm</text>
  <line x1="115" y1="350" x2="185" y2="350" stroke="#0284C7" stroke-width="2.5" marker-end="url(#arrBlue)"/>
  <text x="190" y="354" font-size="11" font-weight="700" fill="#0284C7">+X</text>
  <line x1="115" y1="350" x2="115" y2="280" stroke="#0284C7" stroke-width="2.5" marker-end="url(#arrBlue)"/>
  <text x="120" y="280" font-size="11" font-weight="700" fill="#0284C7">+Y</text>

  <!-- Caja electronica -->
  <rect x="752" y="20" width="142" height="38" rx="6" fill="#0F172A"/>
  <text x="823" y="36" text-anchor="middle" font-size="10" font-weight="700" fill="#FFFFFF">Carcasa Electrónica</text>
  <text x="823" y="50" text-anchor="middle" font-size="9" fill="#94A3B8">ESP32 + TMC5160 + 24V</text>

  <!-- Cotas -->
  <line x1="115" y1="412" x2="805" y2="412" stroke="#0F172A" stroke-width="1.5" marker-start="url(#arr)" marker-end="url(#arr)"/>
  <text x="460" y="432" text-anchor="middle" font-size="12" font-weight="700" fill="#0F172A">
    Ancho útil X = 1700 mm (1.70 m) · Polea GT2 20T → 160 pasos/mm (32 micropasos)
  </text>

  <line x1="860" y1="90" x2="860" y2="350" stroke="#0F172A" stroke-width="1.5" marker-start="url(#arr)" marker-end="url(#arr)"/>
  <text x="876" y="220" text-anchor="middle" font-size="12" font-weight="700" fill="#0F172A" transform="rotate(-90 876 220)">
    Alto útil Y = 700 mm (0.70 m)
  </text>
</svg>"""


def build_architecture_svg() -> str:
    return """<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 940 480" font-family="Segoe UI, Arial, sans-serif">
  <defs>
    <marker id="arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
      <path d="M 0 1 L 10 5 L 0 9 z" fill="#334155"/>
    </marker>
  </defs>
  <rect width="940" height="480" fill="#FFFFFF"/>
  <text x="470" y="26" text-anchor="middle" font-size="16" font-weight="700" fill="#0F172A">
    Arquitectura Integral del Sistema: Potencia, Control Doble Núcleo y App Móvil
  </text>

  <!-- Columna 1: Potencia -->
  <rect x="20" y="48" width="230" height="410" rx="10" fill="#FFF7ED" stroke="#EA580C" stroke-width="2"/>
  <text x="135" y="72" text-anchor="middle" font-size="13" font-weight="700" fill="#9A3412">1. SUBSISTEMA DE POTENCIA</text>

  <rect x="38" y="92" width="194" height="58" rx="6" fill="#FFFFFF" stroke="#FB923C" stroke-width="1.5"/>
  <text x="135" y="114" text-anchor="middle" font-size="12" font-weight="700" fill="#0F172A">Fuente Conmutada 24 V DC</text>
  <text x="135" y="132" text-anchor="middle" font-size="10.5" fill="#475569">Entrada 110/220 VAC → Bus VM 24 V</text>

  <rect x="38" y="176" width="194" height="62" rx="6" fill="#FFFFFF" stroke="#FB923C" stroke-width="1.5"/>
  <text x="135" y="198" text-anchor="middle" font-size="12" font-weight="700" fill="#0F172A">Buck LM2596 (24 V → 12 V)</text>
  <text x="135" y="215" text-anchor="middle" font-size="10.5" fill="#475569">Relé K1 + Solenoide 12 V (L1)</text>
  <text x="135" y="230" text-anchor="middle" font-size="9.5" fill="#B91C1C">Con diodo flyback 1N4007 (D1)</text>

  <rect x="38" y="264" width="194" height="66" rx="6" fill="#FFFFFF" stroke="#FB923C" stroke-width="1.5"/>
  <text x="135" y="286" text-anchor="middle" font-size="12" font-weight="700" fill="#0F172A">Buck LM2596 (24 V → 5.0 V)</text>
  <text x="135" y="303" text-anchor="middle" font-size="10.5" fill="#475569">VIN ESP32 · Relé VCC · Finales 5 V</text>
  <text x="135" y="318" text-anchor="middle" font-size="9.5" fill="#475569">Lado HV del BSS138 (U6)</text>

  <rect x="38" y="356" width="194" height="82" rx="6" fill="#FEF2F2" stroke="#EF4444" stroke-width="1.5"/>
  <text x="135" y="378" text-anchor="middle" font-size="11.5" font-weight="700" fill="#991B1B">Reglas Eléctricas Críticas</text>
  <text x="135" y="396" text-anchor="middle" font-size="10" fill="#7F1D1D">• Ajustar Bucks antes de conectar</text>
  <text x="135" y="411" text-anchor="middle" font-size="10" fill="#7F1D1D">• No alimentar USB + VIN a la vez</text>
  <text x="135" y="426" text-anchor="middle" font-size="10" fill="#7F1D1D">• C1/C2 100 µF / 35 V en VM (&gt;400 mA)</text>

  <!-- Columna 2: Controlador ESP32 + Actuadores -->
  <rect x="275" y="48" width="380" height="410" rx="10" fill="#EFF6FF" stroke="#0284C7" stroke-width="2"/>
  <text x="465" y="72" text-anchor="middle" font-size="13" font-weight="700" fill="#075985">2. CONTROLADOR ESP32 (DOBLE NÚCLEO)</text>

  <rect x="293" y="88" width="166" height="106" rx="6" fill="#FFFFFF" stroke="#38BDF8" stroke-width="1.5"/>
  <text x="376" y="108" text-anchor="middle" font-size="11.5" font-weight="700" fill="#0369A1">Core 0 — Comunicaciones</text>
  <text x="376" y="126" text-anchor="middle" font-size="10" fill="#334155">WiFi Dual (AP + STA)</text>
  <text x="376" y="142" text-anchor="middle" font-size="10" fill="#334155">mDNS: robotpizarra.local</text>
  <text x="376" y="158" text-anchor="middle" font-size="10" fill="#334155">HTTP REST (Puerto 80)</text>
  <text x="376" y="174" text-anchor="middle" font-size="10" fill="#334155">WebSocket RFC-6455 (81)</text>

  <rect x="471" y="88" width="166" height="106" rx="6" fill="#FFFFFF" stroke="#38BDF8" stroke-width="1.5"/>
  <text x="554" y="108" text-anchor="middle" font-size="11.5" font-weight="700" fill="#0369A1">Core 1 — Tiempo Real</text>
  <text x="554" y="126" text-anchor="middle" font-size="10" fill="#334155">AccelStepper (160 p/mm)</text>
  <text x="554" y="142" text-anchor="middle" font-size="10" fill="#334155">SW_SPI TMC5160 (2 µs)</text>
  <text x="554" y="158" text-anchor="middle" font-size="10" fill="#334155">Watchdog JOG (350 ms)</text>
  <text x="554" y="174" text-anchor="middle" font-size="10" fill="#334155">Cola NVS + E-Stop</text>

  <line x1="459" y1="140" x2="471" y2="140" stroke="#0284C7" stroke-width="2"/>

  <rect x="293" y="216" width="344" height="66" rx="6" fill="#FFFFFF" stroke="#64748B" stroke-width="1.5"/>
  <text x="465" y="236" text-anchor="middle" font-size="11.5" font-weight="700" fill="#0F172A">2× Drivers TMC5160T Pro (Ejes X e Y)</text>
  <text x="465" y="253" text-anchor="middle" font-size="10" fill="#475569">Bus SPI: MOSI(D2), SCK(D4), MISO(D23) · CS_X(D17), CS_Y(D22)</text>
  <text x="465" y="269" text-anchor="middle" font-size="10" fill="#475569">32 micropasos · 400 mA por defecto · Motores NEMA 17 (1.5 A)</text>

  <rect x="293" y="298" width="166" height="72" rx="6" fill="#FFFFFF" stroke="#64748B" stroke-width="1.5"/>
  <text x="376" y="318" text-anchor="middle" font-size="11" font-weight="700" fill="#0F172A">4× Finales de Carrera</text>
  <text x="376" y="335" text-anchor="middle" font-size="10" fill="#475569">BSS138 (5V → 3.3V)</text>
  <text x="376" y="351" text-anchor="middle" font-size="10" fill="#475569">X: D25/D26 · Y: D14/D13</text>

  <rect x="471" y="298" width="166" height="72" rx="6" fill="#FFFFFF" stroke="#64748B" stroke-width="1.5"/>
  <text x="554" y="318" text-anchor="middle" font-size="11" font-weight="700" fill="#0F172A">Solenoide Borrador</text>
  <text x="554" y="335" text-anchor="middle" font-size="10" fill="#475569">Relé en D32 (activo LOW)</text>
  <text x="554" y="351" text-anchor="middle" font-size="10" fill="#475569">250 ms estabilización</text>

  <rect x="293" y="386" width="344" height="54" rx="6" fill="#F0FDF4" stroke="#22C55E" stroke-width="1.5"/>
  <text x="465" y="407" text-anchor="middle" font-size="11" font-weight="700" fill="#166534">Memoria Flash No Volátil (NVS Preferences)</text>
  <text x="465" y="424" text-anchor="middle" font-size="10" fill="#14532D">Credenciales WiFi, 1700×700 mm, 160 p/mm, 50 mm/s, 150 mm/s², 400 mA</text>

  <!-- Columna 3: App Movil -->
  <rect x="680" y="48" width="240" height="410" rx="10" fill="#F5F3FF" stroke="#7E22CE" stroke-width="2"/>
  <text x="800" y="72" text-anchor="middle" font-size="13" font-weight="700" fill="#6B21A8">3. APP MÓVIL (EXPO)</text>

  <rect x="698" y="92" width="204" height="74" rx="6" fill="#FFFFFF" stroke="#A855F7" stroke-width="1.5"/>
  <text x="800" y="114" text-anchor="middle" font-size="11.5" font-weight="700" fill="#0F172A">Control y Mapa 2D</text>
  <text x="800" y="131" text-anchor="middle" font-size="10" fill="#475569">Joystick 360° + Pasos ±10/50 mm</text>
  <text x="800" y="147" text-anchor="middle" font-size="10" fill="#475569">Zonas Zigzag + Paro de Emergencia</text>

  <rect x="698" y="184" width="204" height="92" rx="6" fill="#FFFFFF" stroke="#A855F7" stroke-width="1.5"/>
  <text x="800" y="206" text-anchor="middle" font-size="11.5" font-weight="700" fill="#0F172A">Escáner de Pizarra</text>
  <text x="800" y="223" text-anchor="middle" font-size="10" fill="#475569">Cámara + Recorte 4 Esquinas</text>
  <text x="800" y="239" text-anchor="middle" font-size="10" fill="#475569">Homografía Proyectiva 8×8</text>
  <text x="800" y="255" text-anchor="middle" font-size="10" fill="#475569">Filtro "Pizarra Limpia" (sin sombras)</text>

  <rect x="698" y="294" width="204" height="72" rx="6" fill="#FFFFFF" stroke="#A855F7" stroke-width="1.5"/>
  <text x="800" y="316" text-anchor="middle" font-size="11.5" font-weight="700" fill="#0F172A">PDF y Google Drive</text>
  <text x="800" y="333" text-anchor="middle" font-size="10" fill="#475569">Agrupación por Materia/Tema</text>
  <text x="800" y="349" text-anchor="middle" font-size="10" fill="#475569">Exportación multipágina vía Hotspot</text>

  <rect x="698" y="384" width="204" height="56" rx="6" fill="#FFFFFF" stroke="#64748B" stroke-width="1.5"/>
  <text x="800" y="406" text-anchor="middle" font-size="11" font-weight="700" fill="#0F172A">Simulador Virtual Offline</text>
  <text x="800" y="423" text-anchor="middle" font-size="10" fill="#475569">Pruebas y capacitación sin robot</text>

  <!-- Flechas de conexion entre bloques -->
  <line x1="250" y1="210" x2="275" y2="210" stroke="#334155" stroke-width="2" marker-end="url(#arrow)"/>
  <line x1="655" y1="140" x2="680" y2="140" stroke="#334155" stroke-width="2" marker-start="url(#arrow)" marker-end="url(#arrow)"/>
  <text x="667" y="130" text-anchor="middle" font-size="9.5" font-weight="700" fill="#0284C7">WiFi</text>
</svg>"""


def main():
    ASSETS_DIR.mkdir(parents=True, exist_ok=True)
    browser = find_browser()

    # Guardar SVGs tecnicos
    (ASSETS_DIR / "diagrama_cinematica_pizarra.svg").write_text(
        build_kinematics_svg(), encoding="utf-8"
    )
    (ASSETS_DIR / "diagrama_arquitectura_sistema.svg").write_text(
        build_architecture_svg(), encoding="utf-8"
    )
    print("SVGs generados en:", ASSETS_DIR)

    screens = [
        ("app_01_control.png", build_control_html()),
        ("app_02_mapa.png", build_map_html()),
        ("app_03_escaner.png", build_scanner_html()),
        ("app_04_recorte.png", build_recorte_html()),
        ("app_05_ajustes.png", build_settings_html()),
    ]

    with tempfile.TemporaryDirectory() as tmpdir:
        tmp = Path(tmpdir)
        profile_dir = tmp / "edge_profile"
        profile_dir.mkdir(exist_ok=True)

        for filename, html in screens:
            html_path = tmp / f"{filename}.html"
            out_png = ASSETS_DIR / filename
            html_path.write_text(html, encoding="utf-8")
            cmd = [
                browser,
                "--headless",
                "--disable-gpu",
                "--no-first-run",
                "--hide-scrollbars",
                "--force-device-scale-factor=2",
                "--window-size=412,820",
                f"--user-data-dir={profile_dir}",
                f"--screenshot={out_png}",
                html_path.as_uri(),
            ]
            subprocess.run(cmd, check=True, stdout=subprocess.PIPE, stderr=subprocess.PIPE)
            print("PNG generado:", out_png)


if __name__ == "__main__":
    main()
