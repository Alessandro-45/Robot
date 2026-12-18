#!/usr/bin/env python3
"""
Genera robot_borrador.kicad_sch: diagrama de bloques y conexiones del robot borra-pizarras.
Cada bloque es un simbolo propio (rectangulo con pines) y las conexiones se hacen por
etiquetas de red (mismo nombre = mismo cable).

OJO: volver a ejecutarlo SOBRESCRIBE el esquema (se pierden cambios hechos a mano en KiCad).
"""
import uuid, os

PROYECTO = "robot_borrador"
U = 2.54  # 1 unidad de rejilla = 2.54 mm
NC = None  # pin sin conectar

def uid():
    return str(uuid.uuid4())

def esc(s):
    return s.replace("\\", "\\\\").replace('"', '\\"').replace("\n", "\\n")

def f(v):
    return f"{v:.2f}".rstrip("0").rstrip(".")

ROOT = str(uuid.uuid5(uuid.NAMESPACE_URL, PROYECTO + "/raiz"))
SHEET2 = str(uuid.uuid5(uuid.NAMESPACE_URL, PROYECTO + "/hoja-cableado"))

# ---------------------------------------------------------------------------
# Bloques: (lib, ref, valor, x, y, ancho_u, pines_izq, pines_der)
#   pin = (nombre_mostrado, red)   red=None -> sin conectar (X)
# x, y en unidades de rejilla: x = centro del cuerpo, y = fila del primer pin
# ---------------------------------------------------------------------------
TMC_IZQ = lambda cs, st, dr: [
    ("VIO", "+3V3"), ("GND", "GND"), ("SDI", "MOSI"), ("SCK", "SCK"),
    ("SDO", "MISO"), ("CSN", cs), ("STEP", st), ("DIR", dr),
    ("EN", "GND"), ("CLK", NC)]
TMC_DER = lambda m: [
    ("VM", "+24V"), ("GND", "GND"), ("A1", m + "_A1"), ("A2", m + "_A2"),
    ("B1", m + "_B1"), ("B2", m + "_B2")]
MOTOR_IZQ = lambda m: [
    ("A1(bobinaA)", m + "_A1"), ("A2(bobinaA)", m + "_A2"),
    ("B1(bobinaB)", m + "_B1"), ("B2(bobinaB)", m + "_B2")]
FC_DER = lambda red: [("VCC", "+5V"), ("GND", "GND"), ("SIG", red)]

BLOQUES = [
    # --- Alimentacion ---
    ("PSU24", "PS1", "Fuente conmutada 24V", 18, 16, 10,
     [("L", NC), ("N", NC), ("PE", NC)], [("+24V", "+24V"), ("GND", "GND")]),
    ("CAP", "C1", "100uF 35V (VM driver X)", 18, 27, 8,
     [("+", "+24V"), ("-", "GND")], []),
    ("CAP", "C2", "100uF 35V (VM driver Y)", 18, 35, 8,
     [("+", "+24V"), ("-", "GND")], []),
    ("BUCK", "U2", "LM2596  24V -> 12V", 18, 45, 10,
     [("IN+", "+24V"), ("IN-", "GND")], [("OUT+", "+12V"), ("OUT-", "GND")]),
    ("BUCK", "U3", "LM2596  24V -> 5V", 18, 55, 10,
     [("IN+", "+24V"), ("IN-", "GND")], [("OUT+", "+5V"), ("OUT-", "GND")]),
    # --- Control ---
    ("ESP32", "U1", "ESP32 DevKit 30 pines", 72, 18, 14,
     [("VIN(5V)", "+5V"), ("GND", "GND"), ("3V3", "+3V3")],
     [("D2-MOSI", "MOSI"), ("D4-SCK", "SCK"), ("D23-MISO", "MISO"),
      ("D17-CS1", "CS_X"), ("D5-STP1", "STEP_X"), ("D18-DIR1", "DIR_X"),
      ("D22-CS2", "CS_Y"), ("D19-STP2", "STEP_Y"), ("D21-DIR2", "DIR_Y"),
      ("D25-FC_Xmin", "FC_XMIN"), ("D26-FC_Xmax", "FC_XMAX"),
      ("D14-FC_Ymin", "FC_YMIN"), ("D13-FC_Ymax", "FC_YMAX"),
      ("D32-RELE", "RELE_IN")]),
    ("LVL", "U6", "Conv. nivel BSS138 4 canales", 72, 70, 10,
     [("HV", "+5V"), ("GND", "GND"), ("HV1", "FC_XMIN_5V"), ("HV2", "FC_XMAX_5V"),
      ("HV3", "FC_YMIN_5V"), ("HV4", "FC_YMAX_5V")],
     [("LV", "+3V3"), ("GND", "GND"), ("LV1", "FC_XMIN"), ("LV2", "FC_XMAX"),
      ("LV3", "FC_YMIN"), ("LV4", "FC_YMAX")]),
    # --- Finales de carrera ---
    ("FC", "SW1", "Final de carrera X min", 22, 68, 10, [], FC_DER("FC_XMIN_5V")),
    ("FC", "SW2", "Final de carrera X max", 22, 75, 10, [], FC_DER("FC_XMAX_5V")),
    ("FC", "SW3", "Final de carrera Y min", 22, 82, 10, [], FC_DER("FC_YMIN_5V")),
    ("FC", "SW4", "Final de carrera Y max", 22, 89, 10, [], FC_DER("FC_YMAX_5V")),
    # --- Drivers y motores ---
    ("TMC5160", "U4", "TMC5160T Pro - Driver 1 (X)", 118, 16, 10,
     TMC_IZQ("CS_X", "STEP_X", "DIR_X"), TMC_DER("MX")),
    ("TMC5160", "U5", "TMC5160T Pro - Driver 2 (Y)", 118, 36, 10,
     TMC_IZQ("CS_Y", "STEP_Y", "DIR_Y"), TMC_DER("MY")),
    ("NEMA17", "M1", "NEMA 17 1.5A - eje X", 148, 18, 12, MOTOR_IZQ("MX"), []),
    ("NEMA17", "M2", "NEMA 17 1.5A - eje Y", 148, 38, 12, MOTOR_IZQ("MY"), []),
    # --- Borrador ---
    ("RELE", "K1", "Modulo rele 5V (1 canal)", 118, 68, 10,
     [("VCC", "+5V"), ("GND", "GND"), ("IN", "RELE_IN_5V")],
     [("COM", "+12V"), ("NO", "SOL_POS"), ("NC", NC)]),
    ("LVL", "U7", "Conv. nivel BSS138 (rele)", 118, 83, 10,
     [("LV", "+3V3"), ("GND", "GND"), ("LV1", "RELE_IN"),
      ("LV2", NC), ("LV3", NC), ("LV4", NC)],
     [("HV", "+5V"), ("GND", "GND"), ("HV1", "RELE_IN_5V"),
      ("HV2", NC), ("HV3", NC), ("HV4", NC)]),
    ("SOLENOIDE", "L1", "Solenoide 12V (borrador)", 148, 68, 10,
     [("+", "SOL_POS"), ("-", "GND")], []),
    ("DIODO", "D1", "1N4007 flyback", 148, 76, 10,
     [("K(catodo,banda)", "SOL_POS"), ("A(anodo)", "GND")], []),
]

# Recuadros de seccion: (titulo, x1, y1, x2, y2) en unidades
SECCIONES = [
    ("ALIMENTACION", 4, 8, 46, 60),
    ("FINALES DE CARRERA (5V)", 4, 63, 46, 94),
    ("CONTROL (3.3V)", 50, 8, 98, 94),
    ("DRIVERS Y MOTORES", 101, 8, 160, 50),
    ("BORRADOR (SOLENOIDE)", 101, 63, 160, 94),
]

NOTAS = (
    "NOTAS\n"
    "1. GND comun a todo: fuente, bucks, drivers, ESP32, conv. de nivel, finales de carrera, rele y solenoide.\n"
    "2. Ajustar el potenciometro de cada LM2596 con multimetro ANTES de conectar carga (5.0-5.1 V y 12 V).\n"
    "3. No alimentar el ESP32 por USB y por VIN a la vez (salvo que la placa tenga diodo en la linea USB).\n"
    "4. D1 en paralelo con el solenoide: catodo (banda) al borne + del solenoide (NO del rele), anodo a GND.\n"
    "   Nunca poner el diodo directo entre +12V y GND: seria un corto.\n"
    "5. EN de ambos drivers a GND (siempre habilitados, se apagan por software con toff=0). CLK sin conectar.\n"
    "6. Bus SPI compartido (MOSI, SCK, MISO); cada driver con su propio CS. GPIO2 es de strapping: si falla la carga del programa, desconectar MOSI.\n"
    "7. Mismo nombre de etiqueta = mismo cable. Comprobar con multimetro que pines forman cada bobina del motor (A1-A2 y B1-B2).\n"
    "8. Finales (INPUT_PULLUP) y rele activos en LOW. NO usar GPIO12 con BSS138 (strapping VDD_SDIO a 1.8V)."
)

# ---------------------------------------------------------------------------
out = []
w = out.append

def font_eff(size=1.27, justify=None, hide=False, bold=False):
    s = f"(effects (font (size {f(size)} {f(size)}){' (bold yes)' if bold else ''})"
    if justify:
        s += f" (justify {justify})"
    if hide:
        s += " (hide yes)"
    return s + ")"

def lib_symbol(lib, ancho_u, izq, der):
    n = max(len(izq), len(der), 1)
    hw = ancho_u * U / 2
    top, bot = U, -n * U
    lines = [f'(symbol "Robot:{lib}" (pin_numbers (hide yes)) (pin_names (offset 0.762))'
             ' (exclude_from_sim no) (in_bom yes) (on_board yes)',
             f'(property "Reference" "X" (at 0 {f(top + 4)} 0) {font_eff()})',
             f'(property "Value" "{lib}" (at 0 {f(top + 1.5)} 0) {font_eff()})',
             f'(property "Footprint" "" (at 0 0 0) {font_eff(hide=True)})',
             f'(property "Datasheet" "" (at 0 0 0) {font_eff(hide=True)})',
             f'(property "Description" "" (at 0 0 0) {font_eff(hide=True)})',
             f'(symbol "{lib}_1_1"',
             f'(rectangle (start {f(-hw)} {f(top)}) (end {f(hw)} {f(bot)})'
             ' (stroke (width 0.254) (type default)) (fill (type background)))']
    num = 1
    for lado, pins in (("L", izq), ("R", der)):
        for i, (nombre, _) in enumerate(pins):
            y = -i * U
            x, ang = (-hw - U, 0) if lado == "L" else (hw + U, 180)
            lines.append(f'(pin passive line (at {f(x)} {f(y)} {ang}) (length {f(U)})'
                         f' (name "{esc(nombre)}" {font_eff()}) (number "{num}" {font_eff()}))')
            num += 1
    lines.append(")")
    lines.append("(embedded_fonts no))")
    return "\n".join(lines)

def label(nombre, x, y, derecha):
    ang, just = (0, "left bottom") if derecha else (180, "right bottom")
    return (f'(label "{esc(nombre)}" (at {f(x)} {f(y)} {ang}) {font_eff(justify=just)}'
            f' (uuid "{uid()}"))')

def wire(x1, y1, x2, y2):
    return (f'(wire (pts (xy {f(x1)} {f(y1)}) (xy {f(x2)} {f(y2)}))'
            f' (stroke (width 0) (type solid)) (uuid "{uid()}"))')

# Cabecera
w(f'(kicad_sch (version 20250114) (generator "eeschema") (generator_version "9.0")')
w(f'(uuid "{ROOT}")')
w('(paper "A3")')
w('(title_block (title "Robot borra-pizarras - Diagrama de bloques y conexiones")'
  ' (date "2026-12-18") (rev "2") (comment 1 "ESP32 + 2x TMC5160T Pro (SPI) + 4 finales de carrera + solenoide por rele")'
  ' (comment 2 "Fuente 24V: VM drivers directo, LM2596 a 12V (solenoide) y a 5V (ESP32, sensores, rele)"))')

# Librerias embebidas (una por tipo de bloque)
w("(lib_symbols")
vistos = set()
for lib, ref, val, x, y, au, izq, der in BLOQUES:
    if lib not in vistos:
        vistos.add(lib)
        w(lib_symbol(lib, au, izq, der))
w(")")

# Recuadros de seccion
for titulo, x1, y1, x2, y2 in SECCIONES:
    w(f'(rectangle (start {f(x1*U)} {f(y1*U)}) (end {f(x2*U)} {f(y2*U)})'
      f' (stroke (width 0.3) (type dash) (color 72 72 160 1)) (fill (type none)) (uuid "{uid()}"))')
    w(f'(text "{esc(titulo)}" (exclude_from_sim no) (at {f(x1*U + 1.5)} {f(y1*U + 3.5)} 0)'
      f' {font_eff(2.2, "left bottom", bold=True)} (uuid "{uid()}"))')

w(f'(text "{esc(NOTAS)}" (exclude_from_sim no) (at {f(5*U)} {f(98*U)} 0)'
  f' {font_eff(1.6, "left top")} (uuid "{uid()}"))')

# Instancias, cables y etiquetas
for lib, ref, val, x, y, au, izq, der in BLOQUES:
    X, Y = x * U, y * U
    hw = au * U / 2
    w(f'(symbol (lib_id "Robot:{lib}") (at {f(X)} {f(Y)} 0) (unit 1) (exclude_from_sim no)'
      f' (in_bom no) (on_board no) (dnp no) (uuid "{uid()}")')  # solo documentacion: el BOM sale de la hoja 2
    # Referencia interna "#B_.." (oculta) para no duplicar las de la hoja 2; el nombre visible va en "Bloque"
    w(f'(property "Reference" "#B_{ref}" (at {f(X)} {f(Y - U - 4)} 0) {font_eff(1.5, hide=True)})')
    w(f'(property "Bloque" "{ref}" (at {f(X)} {f(Y - U - 4)} 0) {font_eff(1.5, bold=True)})')
    w(f'(property "Value" "{esc(val)}" (at {f(X)} {f(Y - U - 1.5)} 0) {font_eff()})')
    for p in ("Footprint", "Datasheet", "Description"):
        w(f'(property "{p}" "" (at {f(X)} {f(Y)} 0) {font_eff(hide=True)})')
    total = len(izq) + len(der)
    for n in range(1, total + 1):
        w(f'(pin "{n}" (uuid "{uid()}"))')
    w(f'(instances (project "{PROYECTO}" (path "/{ROOT}" (reference "#B_{ref}") (unit 1)))))')

    for lado, pins in (("L", izq), ("R", der)):
        for i, (_, red) in enumerate(pins):
            py = Y + i * U
            px = X - hw - U if lado == "L" else X + hw + U
            if red is None:
                w(f'(no_connect (at {f(px)} {f(py)}) (uuid "{uid()}"))')
                continue
            ex = px - 2 * U if lado == "L" else px + 2 * U
            w(wire(px, py, ex, py))
            w(label(red, ex, py, derecha=(lado == "R")))

# Hoja 2 (cableado) como hoja jerarquica
SX, SY, SW_, SH = 108 * U, 53 * U, 44 * U, 7 * U
w(f'(sheet (at {f(SX)} {f(SY)}) (size {f(SW_)} {f(SH)}) (exclude_from_sim no) (in_bom yes) (on_board yes) (dnp no)'
  f' (fields_autoplaced yes) (stroke (width 0.1524) (type solid)) (fill (color 255 255 225 1)) (uuid "{SHEET2}")'
  f' (property "Sheetname" "Hoja 2 - Cableado" (at {f(SX)} {f(SY - 0.7)} 0) {font_eff(1.5, "left bottom", bold=True)})'
  f' (property "Sheetfile" "cableado.kicad_sch" (at {f(SX)} {f(SY + SH + 0.6)} 0) {font_eff(justify="left top")})'
  f' (instances (project "{PROYECTO}" (path "/{ROOT}" (page "2")))))')
w(f'(text "Doble clic en el recuadro para abrir el esquema de cableado" (exclude_from_sim no) (at {f(SX + 2)} {f(SY + SH/2 + 1)} 0) {font_eff(1.3, "left bottom")} (uuid "{uid()}"))')

w('(sheet_instances (path "/" (page "1")))')
w("(embedded_fonts no))")

aqui = os.path.dirname(os.path.abspath(__file__))
with open(os.path.join(aqui, PROYECTO + ".kicad_sch"), "w", encoding="utf-8") as fh:
    fh.write("\n".join(out) + "\n")
lib_txt = ['(kicad_symbol_lib (version 20241209) (generator "generar_esquema")']
hechos = set()
for lib, ref, val, x, y, au, izq, der in BLOQUES:
    if lib not in hechos:
        hechos.add(lib)
        lib_txt.append(lib_symbol(lib, au, izq, der).replace('(symbol "Robot:', '(symbol "', 1))
import generar_cableado
for nombre, txt in generar_cableado.generar(aqui, PROYECTO, ROOT, SHEET2).items():
    lib_txt.append(txt.replace('(symbol "Robot:', '(symbol "', 1))
lib_txt.append(")")
with open(os.path.join(aqui, "Robot.kicad_sym"), "w", encoding="utf-8") as fh:
    fh.write("\n".join(lib_txt) + "\n")
with open(os.path.join(aqui, "sym-lib-table"), "w") as fh:
    fh.write('(sym_lib_table\n  (version 7)\n  (lib (name "Robot")(type "KiCad")(uri "${KIPRJMOD}/Robot.kicad_sym")(options "")(descr "Bloques del robot borra-pizarras"))\n)\n')
pro = os.path.join(aqui, PROYECTO + ".kicad_pro")
import json
cfg = {}
if os.path.exists(pro):
    try:
        cfg = json.load(open(pro))
    except ValueError:
        cfg = {}
cfg.setdefault("meta", {"filename": PROYECTO + ".kicad_pro", "version": 3})
# La hoja 1 (bloques) usa etiquetas locales con los mismos nombres que las redes de
# alimentacion globales de la hoja 2; es intencional (es solo documentacion).
cfg.setdefault("erc", {}).setdefault("rule_severities", {})["same_local_global_label"] = "ignore"
with open(pro, "w") as fh:
    json.dump(cfg, fh, indent=2)
print("Esquema generado:", os.path.join(aqui, PROYECTO + ".kicad_sch"))
