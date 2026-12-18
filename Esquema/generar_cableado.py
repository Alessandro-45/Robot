#!/usr/bin/env python3
"""
Hoja 2 del esquema: cableado electrico (cables reales para las senales y simbolos de
alimentacion estandar de KiCad para +24V, +12V, +5V, +3V3 y GND).
Lo llama generar_esquema.py; no ejecutarlo solo.
"""
import math, os, uuid

U = 2.54

def _buscar_symdir():
    candidatos = [
        os.environ.get("KICAD_SYMBOL_DIR", ""),
        r"C:\Program Files\KiCad\10.0\share\kicad\symbols",
        r"C:\Program Files\KiCad\9.0\share\kicad\symbols",
        "/Applications/KiCad/KiCad.app/Contents/SharedSupport/symbols",
        "/usr/share/kicad/symbols",
    ]
    for ruta in candidatos:
        if ruta and os.path.isdir(ruta):
            return ruta
    raise FileNotFoundError(
        "No se encontro la carpeta de simbolos KiCad. Defina KICAD_SYMBOL_DIR."
    )

SYMDIR = _buscar_symdir()


# ----------------------------------------------------------------------------- s-expr
def _tokens(s):
    i, n = 0, len(s)
    while i < n:
        c = s[i]
        if c in "()":
            yield c; i += 1
        elif c.isspace():
            i += 1
        elif c == '"':
            j = i + 1
            while s[j] != '"':
                j += 2 if s[j] == "\\" else 1
            yield s[i:j + 1]; i = j + 1
        else:
            j = i
            while j < n and not s[j].isspace() and s[j] not in "()":
                j += 1
            yield s[i:j]; i = j

def _parse(s):
    st = [[]]
    for t in _tokens(s):
        if t == "(":
            st.append([])
        elif t == ")":
            x = st.pop(); st[-1].append(x)
        else:
            st[-1].append(t)
    return st[0][0]

def _dump(x):
    return "(" + " ".join(_dump(y) for y in x) + ")" if isinstance(x, list) else x

_cache = {}
def simbolo_std(lib, nombre):
    """Devuelve (texto_lib_symbol, pines{num:(x,y)}, props{nombre:(x,y)}) de la libreria oficial."""
    key = (lib, nombre)
    if key in _cache:
        return _cache[key]
    path = os.path.join(SYMDIR, lib + ".kicad_sym")
    if path not in _cache:
        _cache[path] = _parse(open(path, encoding="utf-8").read())
    for e in _cache[path]:
        if isinstance(e, list) and e[0] == "symbol" and e[1] == f'"{nombre}"':
            sym = list(e)
            break
    else:
        raise KeyError(key)
    pines, props = {}, {}
    def walk(x):
        if isinstance(x, list) and x:
            if x[0] == "pin":
                at = next(y for y in x if isinstance(y, list) and y[0] == "at")
                num = next(y for y in x if isinstance(y, list) and y[0] == "number")[1].strip('"')
                pines[num] = (float(at[1]), float(at[2]))
            for y in x:
                walk(y)
    walk(sym)
    for y in sym:
        if isinstance(y, list) and y[0] == "property":
            at = next(z for z in y if isinstance(z, list) and z[0] == "at")
            props[y[1].strip('"')] = (float(at[1]), float(at[2]))
    sym[1] = f'"{lib}:{nombre}"'
    _cache[key] = (_dump(sym), pines, props)
    return _cache[key]


# ----------------------------------------------------------------------------- utilidades
def f(v):
    return f"{v:.3f}".rstrip("0").rstrip(".")

def esc(s):
    return s.replace("\\", "\\\\").replace('"', '\\"').replace("\n", "\\n")

def eff(size=1.27, justify=None, hide=False, bold=False):
    s = f"(effects (font (size {f(size)} {f(size)}){' (bold yes)' if bold else ''})"
    if justify:
        s += f" (justify {justify})"
    if hide:
        s += " (hide yes)"
    return s + ")"

def rot(x, y, ang):
    # rotacion antihoraria en coordenadas de libreria (y hacia arriba)
    a = ang % 360
    return {0: (x, y), 90: (-y, x), 180: (-x, -y), 270: (y, -x)}[a]


class Hoja:
    def __init__(self, proyecto, ruta_instancia):
        self.proyecto = proyecto
        self.inst_path = ruta_instancia            # "/<root>/<sheet>"
        self.items = []
        self.libs = {}                        # lib_id -> texto
        self.wires = []                       # ((x1,y1),(x2,y2)) en mm
        self.pin_pts = []                     # puntos de conexion de pines (mm)
        self.npwr = 0

    # --- bloques propios (rectangulo con pines en los 4 lados) ---------------------
    def bloque(self, lib, ref, valor, xu, yu, ancho_u, izq=(), der=(), arriba=(), abajo=(),
               etq="arriba"):
        """
        izq/der: [(clave, nombre, tipo)]  -> filas hacia abajo desde la primera
        arriba/abajo: [(clave, nombre, tipo, x_u)]  x_u relativo al centro
        etq: "arriba" (referencia y valor centrados sobre el bloque) o "arriba_izq"
        Devuelve dict clave -> (x_mm, y_mm) del extremo de conexion de cada pin.
        """
        n = max(len(izq), len(der), 1)
        hw = ancho_u * U / 2
        # espacio interior para los nombres (verticales) de los pines de arriba/abajo
        pad = lambda ps: max((math.ceil(len(p[1]) * 0.45) + 1 for p in ps), default=0)
        top, bot = U * (1 + pad(arriba)), -(n + pad(abajo)) * U

        def geo(lado, i, p):
            if lado == "L":
                return -hw - U, -i * U, 0
            if lado == "R":
                return hw + U, -i * U, 180
            if lado == "T":
                return p[3] * U, top + U, 270
            return p[3] * U, bot - U, 90

        lados = (("L", izq), ("R", der), ("T", arriba), ("B", abajo))
        if f"Robot:{lib}" not in self.libs:
            L = [f'(symbol "Robot:{lib}" (pin_numbers (hide yes)) (pin_names (offset 0.762))'
                 ' (exclude_from_sim no) (in_bom yes) (on_board yes)',
                 f'(property "Reference" "X" (at 0 {f(top + 4)} 0) {eff()})',
                 f'(property "Value" "{lib}" (at 0 {f(top + 1.5)} 0) {eff()})',
                 f'(property "Footprint" "" (at 0 0 0) {eff(hide=True)})',
                 f'(property "Datasheet" "" (at 0 0 0) {eff(hide=True)})',
                 f'(property "Description" "" (at 0 0 0) {eff(hide=True)})',
                 f'(symbol "{lib}_1_1"',
                 f'(rectangle (start {f(-hw)} {f(top)}) (end {f(hw)} {f(bot)})'
                 ' (stroke (width 0.254) (type default)) (fill (type background)))']
            num = 1
            for lado, pins in lados:
                for i, p in enumerate(pins):
                    x, y, a = geo(lado, i, p)
                    L.append(f'(pin {p[2]} line (at {f(x)} {f(y)} {a}) (length {f(U)})'
                             f' (name "{esc(p[1])}" {eff()}) (number "{num}" {eff()}))')
                    num += 1
            L.append(")")
            L.append("(embedded_fonts no))")
            self.libs[f"Robot:{lib}"] = "\n".join(L)

        X, Y = xu * U, yu * U
        pts = {}
        for lado, pins in lados:
            for i, p in enumerate(pins):
                x, y, _ = geo(lado, i, p)
                pts[p[0]] = (X + x, Y - y)
        arriba_y = Y - top
        if etq == "arriba_izq":
            ra, va, just = (X - hw, arriba_y - 4), (X - hw, arriba_y - 1.5), "left"
        else:
            ra, va, just = (X, arriba_y - 4), (X, arriba_y - 1.5), None
        self._instancia(f"Robot:{lib}", ref, valor, X, Y, 0, len(pts),
                        ref_at=ra, val_at=va, ref_bold=True, just=just)
        self.pin_pts += list(pts.values())
        return pts

    # --- simbolos de la libreria oficial --------------------------------------------
    def std(self, lib, nombre, ref, valor, xu, yu, ang=0, ocultar_ref=False, ref_dxy=None, val_dxy=None,
            just=None, ang_txt=0):
        txt, pines, props = simbolo_std(lib, nombre)
        self.libs[f"{lib}:{nombre}"] = txt
        X, Y = xu * U, yu * U
        def tr(p):
            x, y = rot(p[0], p[1], ang)
            return (X + x, Y - y)
        ra = tr(props.get("Reference", (0, 0)))
        va = tr(props.get("Value", (0, 0)))
        if ref_dxy: ra = (X + ref_dxy[0], Y + ref_dxy[1])
        if val_dxy: va = (X + val_dxy[0], Y + val_dxy[1])
        self._instancia(f"{lib}:{nombre}", ref, valor, X, Y, ang, None, pin_nums=list(pines),
                        ref_at=ra, val_at=va, ref_hide=ocultar_ref, just=just, ang_txt=ang_txt)
        pts = {k: tr(v) for k, v in pines.items()}
        self.pin_pts += list(pts.values())
        return pts

    def _instancia(self, lib_id, ref, valor, X, Y, ang, npins, pin_nums=None, ref_at=(0, 0),
                   val_at=(0, 0), ref_hide=False, ref_bold=False, just=None, ang_txt=0):
        nums = pin_nums if pin_nums is not None else [str(i) for i in range(1, npins + 1)]
        es_pwr = ref.startswith("#")
        s = [f'(symbol (lib_id "{lib_id}") (at {f(X)} {f(Y)} {ang}) (unit 1) (exclude_from_sim no)'
             f' (in_bom {"no" if es_pwr else "yes"}) (on_board {"no" if es_pwr else "yes"}) (dnp no) (uuid "{uuid.uuid4()}")',
             f'(property "Reference" "{ref}" (at {f(ref_at[0])} {f(ref_at[1])} {ang_txt}) {eff(1.5 if ref_bold else 1.27, just, hide=ref_hide or es_pwr, bold=ref_bold)})',
             f'(property "Value" "{esc(valor)}" (at {f(val_at[0])} {f(val_at[1])} {ang_txt}) {eff(justify=just)})']
        for p in ("Footprint", "Datasheet", "Description"):
            s.append(f'(property "{p}" "" (at {f(X)} {f(Y)} 0) {eff(hide=True)})')
        for n in nums:
            s.append(f'(pin "{n}" (uuid "{uuid.uuid4()}"))')
        s.append(f'(instances (project "{self.proyecto}" (path "{self.inst_path}" (reference "{ref}") (unit 1)))))')
        self.items.append("\n".join(s))

    # --- alimentacion ----------------------------------------------------------------
    def pwr(self, red, pt):
        """Coloca un simbolo de alimentacion (power:...) con su pin en pt (mm)."""
        self.npwr += 1
        ref = f"#PWR{self.npwr:03d}"
        if red == "GND":
            self.std("power", "GND", ref, "GND", pt[0] / U, pt[1] / U, val_dxy=(0, 4.2))
        else:
            self.std("power", red, ref, red, pt[0] / U, pt[1] / U, val_dxy=(0, -3.6))

    def pwr_stub(self, red, pt, dx_u):
        """Cable corto horizontal desde un pin y simbolo de alimentacion al final."""
        fin = (pt[0] + dx_u * U, pt[1])
        self.cable(pt, fin)
        self.pwr(red, fin)

    def nc(self, pt):
        self.items.append(f'(no_connect (at {f(pt[0])} {f(pt[1])}) (uuid "{uuid.uuid4()}"))')

    # --- cables ----------------------------------------------------------------------
    def cable(self, *pts):
        for a, b in zip(pts, pts[1:]):
            if a != b:
                self.wires.append((a, b))

    def ruta(self, a, b, xu_tronco):
        """a -> horizontal hasta x del tronco -> vertical -> horizontal hasta b."""
        xt = xu_tronco * U
        self.cable(a, (xt, a[1]), (xt, b[1]), b)

    def texto(self, t, xu, yu, size=1.27, bold=False, justify="left bottom"):
        self.items.append(f'(text "{esc(t)}" (exclude_from_sim no) (at {f(xu*U)} {f(yu*U)} 0)'
                          f' {eff(size, justify, bold=bold)} (uuid "{uuid.uuid4()}"))')

    # --- salida ----------------------------------------------------------------------
    def _uniones(self):
        def k(p): return (round(p[0], 3), round(p[1], 3))
        ends = {}
        for a, b in self.wires:
            for p in (a, b):
                ends[k(p)] = ends.get(k(p), 0) + 1
        pins = {}
        for p in self.pin_pts:
            pins[k(p)] = pins.get(k(p), 0) + 1
        res = []
        for p, n in ends.items():
            grado = n + pins.get(p, 0)
            for a, b in self.wires:
                (x1, y1), (x2, y2) = k(a), k(b)
                if p in (k(a), k(b)):
                    continue
                if x1 == x2 == p[0] and min(y1, y2) < p[1] < max(y1, y2):
                    grado += 2
                if y1 == y2 == p[1] and min(x1, x2) < p[0] < max(x1, x2):
                    grado += 2
            if grado >= 3:
                res.append(p)
        return res

    def texto_archivo(self, hoja_uuid, titulo, comentarios):
        o = [f'(kicad_sch (version 20250114) (generator "eeschema") (generator_version "9.0")',
             f'(uuid "{hoja_uuid}")', '(paper "A3")',
             f'(title_block (title "{esc(titulo)}") (date "2026-12-18") (rev "2")'
             + "".join(f' (comment {i+1} "{esc(c)}")' for i, c in enumerate(comentarios)) + ")",
             "(lib_symbols"] + list(self.libs.values()) + [")"]
        for p in self._uniones():
            o.append(f'(junction (at {f(p[0])} {f(p[1])}) (diameter 0) (color 0 0 0 0) (uuid "{uuid.uuid4()}"))')
        for a, b in self.wires:
            o.append(f'(wire (pts (xy {f(a[0])} {f(a[1])}) (xy {f(b[0])} {f(b[1])}))'
                     f' (stroke (width 0) (type solid)) (uuid "{uuid.uuid4()}"))')
        o += self.items
        o.append("(embedded_fonts no))")
        return "\n".join(o) + "\n"


# ============================================================================== HOJA 2
def generar(carpeta, proyecto, root_uuid, sheet_uuid, archivo="cableado.kicad_sch"):
    h = Hoja(proyecto, f"/{root_uuid}/{sheet_uuid}")
    P = "passive"
    PO = "power_out"

    # ---------------------------------------------------------------- ALIMENTACION
    h.texto("ALIMENTACION", 5, 6, 2.2, bold=True)
    ps = h.bloque("FUENTE_24V", "PS1", "Fuente conmutada 24V", 18, 12, 8,
                  izq=[("L", "L", P), ("N", "N", P), ("PE", "PE", P)],
                  der=[("V+", "+24V", PO), ("G", "GND", PO)])
    for k in ("L", "N", "PE"):
        h.nc(ps[k])
    h.texto("Entrada 110/220 VAC", 7, 17.5, 1.1)
    h.pwr_stub("+24V", ps["V+"], 3)
    h.pwr_stub("GND", ps["G"], 3)

    for ref, xu, yu, red, nota in (("U2", 18, 26, "+12V", "Ajustar a 12.0 V antes de conectar carga"),
                                   ("U3", 18, 38, "+5V", "Ajustar a 5.0-5.1 V antes de conectar carga")):
        b = h.bloque("LM2596_MODULO", ref, f"Buck LM2596  24V -> {red[1:]}", xu, yu, 10,
                     izq=[("IN+", "IN+", P), ("IN-", "IN-", P)],
                     der=[("OUT+", "OUT+", PO), ("OUT-", "OUT-", P)])
        h.pwr_stub("+24V", b["IN+"], -3)
        h.pwr_stub("GND", b["IN-"], -3)
        h.pwr_stub(red, b["OUT+"], 3)
        h.pwr_stub("GND", b["OUT-"], 3)
        h.texto(nota, xu - 9, yu + 4.5, 1.1)

    # ---------------------------------------------------------------- FINALES DE CARRERA
    h.texto("FINALES DE CARRERA (modulos 5V)", 5, 51, 2.2, bold=True)
    sw = []
    for i, (ref, nom) in enumerate((("SW1", "X min"), ("SW2", "X max"), ("SW3", "Y min"), ("SW4", "Y max"))):
        b = h.bloque("FINAL_CARRERA", ref, f"Final de carrera {nom}", 14, 56 + 8 * i, 8,
                     der=[("VCC", "VCC", P), ("SIG", "SIG", P), ("GND", "GND", P)])
        h.pwr_stub("+5V", b["VCC"], 2)
        h.pwr_stub("GND", b["GND"], 2)
        sw.append(b)

    lvl = h.bloque("CONV_NIVEL_4CH", "U6", "Conv. nivel BSS138", 42, 60, 14,
                   izq=[(f"HV{i}", f"HV{i}", P) for i in range(1, 5)],
                   der=[(f"LV{i}", f"LV{i}", P) for i in range(1, 5)],
                   arriba=[("HV", "HV", P, -5), ("LV", "LV", P, 5)],
                   abajo=[("GND", "GND", P, 0)])
    h.pwr("+5V", lvl["HV"])
    h.pwr("+3V3", lvl["LV"])
    h.pwr("GND", lvl["GND"])
    # SIG -> HVn  (SW1 baja; SW2..SW4 suben: tronco mas a la derecha cuanto mas abajo)
    for i, xt in enumerate((25, 27, 29, 31)):
        h.ruta(sw[i]["SIG"], lvl[f"HV{i+1}"], xt)

    # ---------------------------------------------------------------- ESP32
    h.texto("CONTROL", 60, 33, 2.2, bold=True)
    der_esp = [("MOSI", "D2-MOSI"), ("SCK", "D4-SCK"), ("MISO", "D23-MISO"),
               ("CS1", "D17-CS1"), ("STP1", "D5-STP1"), ("DIR1", "D18-DIR1"),
               ("CS2", "D22-CS2"), ("STP2", "D19-STP2"), ("DIR2", "D21-DIR2"),
               ("RELE", "D32-RELE")]
    esp = h.bloque("ESP32_DEVKIT", "U1", "ESP32 DevKit 30 pines", 74, 46, 20, etq="arriba_izq",
                   izq=[("FC1", "D25-FC_Xmin", P), ("FC2", "D26-FC_Xmax", P),
                        ("FC3", "D14-FC_Ymin", P), ("FC4", "D13-FC_Ymax", P)],
                   der=[(k, n, P) for k, n in der_esp],
                   arriba=[("VIN", "VIN(5V)", P, 5), ("3V3", "3V3", PO, 8)],
                   abajo=[("GND", "GND", P, 0)])
    h.pwr("+5V", esp["VIN"])
    h.pwr("+3V3", esp["3V3"])
    h.pwr("GND", esp["GND"])
    # LVn -> GPIO (todas suben; tronco mas a la derecha cuanto mas abajo)
    for i, xt in enumerate((55, 57, 59, 61)):
        h.ruta(lvl[f"LV{i+1}"], esp[f"FC{i+1}"], xt)

    # ---------------------------------------------------------------- DRIVERS
    h.texto("DRIVERS Y MOTORES (VM = 24V)", 130, 9, 2.2, bold=True)
    drv = []
    for ref, yu, eje in (("U4", 14, "X"), ("U5", 40, "Y")):
        b = h.bloque("TMC5160T_PRO", ref, f"TMC5160T Pro - eje {eje}", 118, yu, 16, etq="arriba_izq",
                     izq=[("SDI", "SDI", P), ("SCK", "SCK", P), ("SDO", "SDO", P), ("CSN", "CSN", P),
                          ("STEP", "STEP", P), ("DIR", "DIR", P), ("CLK", "CLK", P)],
                     der=[("A1", "A1", P), ("A2", "A2", P), ("B1", "B1", P), ("B2", "B2", P)],
                     arriba=[("VIO", "VIO", P, 3), ("VM", "VM", P, 6)],
                     abajo=[("GND", "GND", P, -6), ("EN", "EN", P, -3), ("GNDP", "GND", P, 6)])
        h.pwr("+3V3", b["VIO"])
        h.pwr("+24V", b["VM"])
        for k in ("GND", "EN", "GNDP"):
            h.pwr("GND", b[k])
        h.nc(b["CLK"])
        drv.append(b)

    # Bus SPI y senales de paso: tronco por senal (x creciente = menos cruces)
    rutas = [("MOSI", ["SDI"], [0, 1]), ("SCK", ["SCK"], [0, 1]), ("MISO", ["SDO"], [0, 1]),
             ("CS1", ["CSN"], [0]), ("STP1", ["STEP"], [0]), ("DIR1", ["DIR"], [0]),
             ("CS2", ["CSN"], [1]), ("STP2", ["STEP"], [1]), ("DIR2", ["DIR"], [1])]
    for i, (pin_esp, (pin_drv,), cuales) in enumerate(rutas):
        xt = (88 + 2 * i) * U
        a = esp[pin_esp]
        dest = [drv[c][pin_drv] for c in cuales]
        ys = [a[1]] + [d[1] for d in dest]
        h.cable(a, (xt, a[1]))
        h.cable((xt, min(ys)), (xt, max(ys)))
        for d in dest:
            h.cable((xt, d[1]), d)

    # Condensadores de VM
    for ref, yu, drvn in (("C1", 30, "X"), ("C2", 56, "Y")):
        c = h.std("Device", "C_Polarized", ref, "100uF 35V", 131, yu,
                  ref_dxy=(3.0, -0.5), val_dxy=(3.0, 2.0), just="left")
        h.pwr("+24V", c["1"])
        h.pwr("GND", c["2"])
        h.texto(f"junto a VM del driver {drvn}", 131, yu + 3.6, 1.0)

    # Motores
    for ref, b, yu, eje in (("M1", drv[0], 20, "X"), ("M2", drv[1], 46, "Y")):
        m = h.std("Motor", "Stepper_Motor_bipolar", ref, f"NEMA 17 1.5A eje {eje}", 148, yu,
                  ref_dxy=(7.0, 0.5), val_dxy=(0, 9.0))
        h.cable(b["A1"], (m["2"][0], b["A1"][1]), m["2"])
        h.cable(b["A2"], (m["1"][0], b["A2"][1]), m["1"])
        h.ruta(b["B1"], m["3"], 137)
        h.ruta(b["B2"], m["4"], 135)
        for nombre, pin, dx, dy in (("A1", "2", 0.6, -0.6), ("A2", "1", -4.0, -0.6),
                                    ("B1", "3", -4.0, -0.6), ("B2", "4", -4.0, -0.6)):
            p = m[pin]
            h.texto(nombre, (p[0] + dx) / U, (p[1] + dy) / U, 1.0)

    # ---------------------------------------------------------------- BORRADOR
    h.texto("BORRADOR (solenoide 12V)", 112, 74, 2.2, bold=True)
    u7 = h.bloque("CONV_NIVEL_4CH", "U7", "Conv. nivel BSS138 (rele)", 98, 82, 14, etq="arriba_izq",
                  izq=[(f"HV{i}", f"HV{i}", P) for i in range(1, 5)],
                  der=[(f"LV{i}", f"LV{i}", P) for i in range(1, 5)],
                  arriba=[("HV", "HV", P, -5), ("LV", "LV", P, 5)],
                  abajo=[("GND", "GND", P, 0)])
    h.pwr("+5V", u7["HV"])
    h.pwr("+3V3", u7["LV"])
    h.pwr("GND", u7["GND"])
    for i in range(2, 5):
        h.nc(u7[f"HV{i}"])
        h.nc(u7[f"LV{i}"])

    k1 = h.bloque("RELE_MODULO", "K1", "Modulo rele 5V 1 canal", 118, 84, 12, etq="arriba_izq",
                  izq=[("IN", "IN", P)],
                  der=[("COM", "COM", P), ("NO", "NO", P), ("NC", "NC", P)],
                  arriba=[("VCC", "VCC", P, 4)], abajo=[("GND", "GND", P, 0)])
    h.pwr("+5V", k1["VCC"])
    h.pwr("GND", k1["GND"])
    h.pwr_stub("+12V", k1["COM"], 2)
    h.nc(k1["NC"])
    h.ruta(esp["RELE"], u7["LV1"], 108)
    hv1 = u7["HV1"]
    kin = k1["IN"]
    h.cable(hv1, (88 * U, hv1[1]), (88 * U, 92 * U), (109 * U, 92 * U), (109 * U, kin[1]), kin)

    l1 = h.std("Device", "ElectromagneticActor", "L1", "Solenoide 12V", 134, 89, ang=180,
               ref_dxy=(-11, 0.5), val_dxy=(-11, 3.0))
    d1 = h.std("Device", "D", "D1", "1N4007", 142, 89.5, ang=270,
               ref_dxy=(3.0, -0.5), val_dxy=(3.0, 2.0), just="left", ang_txt=90)
    no = k1["NO"]
    h.cable(no, (l1["2"][0], no[1]), (d1["1"][0], no[1]))     # riel superior (SOL+)
    h.cable((l1["2"][0], no[1]), l1["2"])
    h.cable((d1["1"][0], no[1]), d1["1"])
    medio = ((l1["1"][0] + d1["2"][0]) / 2, l1["1"][1])
    h.cable(l1["1"], medio, d1["2"])                          # riel inferior (GND)
    h.pwr("GND", medio)
    h.texto("D1 flyback: banda (K) al + del solenoide", 112, 96, 1.1)

    # ---------------------------------------------------------------- NOTAS
    h.texto("NOTAS\n"
            "1. Todas las tierras son el mismo nodo (GND comun). Los simbolos +24V, +12V, +5V y +3V3 con el mismo\n"
            "   nombre estan conectados entre si.\n"
            "2. Ajustar cada LM2596 con multimetro ANTES de conectar carga.\n"
            "3. No alimentar el ESP32 por USB y por VIN a la vez (salvo diodo en la linea USB).\n"
            "4. Bus SPI compartido (MOSI/SCK/MISO), un CS por driver. EN a GND: drivers siempre habilitados.\n"
            "5. Cables que se cruzan SIN punto NO estan conectados. Solo hay union donde hay punto.\n"
            "6. Verificar con multimetro que cables forman cada bobina del motor (A1-A2, B1-B2).\n"
            "7. Finales (INPUT_PULLUP) y rele activos en LOW. NO usar GPIO12 (VDD_SDIO). Si falla carga USB, desconectar D2-MOSI.",
            5, 92, 1.4, justify="left top")

    texto = h.texto_archivo(str(uuid.uuid5(uuid.NAMESPACE_URL, proyecto + "/" + archivo)),
                            "Robot borra-pizarras - Esquema de cableado",
                            ["Senales con cable, alimentacion con simbolos estandar",
                             "Hoja 2 de 2 - ver hoja 1 para el diagrama de bloques"])
    with open(os.path.join(carpeta, archivo), "w", encoding="utf-8") as fh:
        fh.write(texto)
    # simbolos propios para exportar a la libreria Robot
    return {k.split(":", 1)[1]: v for k, v in h.libs.items() if k.startswith("Robot:")}
