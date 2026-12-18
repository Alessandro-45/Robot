---
titulo: Manual Técnico de Ingeniería y Mantenimiento
titulo_corto: Manual Técnico — Robot Borra-Pizarras
subtitulo: Subsistema Mecánico, Electrónica, Firmware Doble Núcleo, App Móvil y Protocolos
tipo: MANUAL TÉCNICO DE INGENIERÍA
proyecto: Diseño de un Limpiador y Escáner Robótico de Pizarras (Acta/Contrato 239-2024)
programa: Gran Misión Ciencia, Tecnología e Innovación Dr. Humberto Fernández Morán
responsable: Prof. Yosly Caridad Hernández Bieliukas
audiencia: Personal técnico, ingenieros de mantenimiento y desarrolladores
version: 2.0 (Esquemas Rev. 2 sincronizados)
fecha: Diciembre 2026
---

## 1. Resumen Ejecutivo de Ingeniería y Especificaciones Técnicas

Este manual documenta la arquitectura completa de ingeniería del **Sistema Automático Limpiador y Escáner Robótico de Pizarras Acrílicas**, incluyendo los parámetros mecánicos confirmados, los planos electrónicos actualizados (**Revisión 2**, validada sin errores ERC en KiCad 10), la arquitectura del firmware en **ESP32 doble núcleo**, la interfaz móvil en **React Native / Expo**, el protocolo de red y los procedimientos de mantenimiento y respaldo.

### Decisiones de diseño y refinamiento

1. **Reorientación a pizarras acrílicas:** Las pruebas de ingeniería demostraron que el polvo fino de tiza penetra en guías, poleas y circuitos electrónicos, degradando severamente la vida útil del hardware. Se estandarizó el prototipo para operar en **pizarras acrílicas de marcador borrable en seco**, omitiendo sistemas de aspiración de polvo de tiza.
2. **Gestión oculta de cableado y carcasa protectora:** El diseño definitivo encapsula la electrónica y canaliza internamente el cableado hacia los sensores de límite y motores para proteger contra desgaste mecánico y manipulación accidental.
3. **Sincronización Hardware–Esquema–Firmware (Rev. 2):** Los planos eléctricos en `Esquema/` reflejan exactamente el pinout real cargado en campo en el ESP32 (`D25/D26/D14/D13` para finales de carrera y `D32` para el relé del solenoide), evitando discrepancias durante tareas de mantenimiento.

### Tabla maestra de especificaciones técnicas

| Parámetro | Especificación confirmada | Observación / Fuente |
|---|---|---|
| **Cinemática** | Cartesiana 2 ejes (`X`, `Y`) + actuador normal (`Z`) | 1 motor por eje, desplazamientos independientes |
| **Área útil de trabajo** | `1700 mm (X) × 700 mm (Y)` (`1.70 m × 0.70 m`) | Configurable en NVS (`widthMm`, `heightMm`) |
| **Motores** | `2 × NEMA 17`, `1.8°` (200 pasos/rev), `1.5 A` | Bobinas bipolares identificadas con multímetro |
| **Drivers paso a paso** | `2 × TMC5160T Pro V1.0` (`R_sense = 0.075 Ω`) | Configurados por `SW_SPI`, StealthChop activo |
| **Transmisión confirmada** | Correa dentada **GT2** (paso `2 mm`) + polea **20 dientes** | `40.0 mm/rev` |
| **Resolución de movimiento** | `160 pasos/mm` a `32 micropasos` (`6.25 µm/paso`) | `80 pasos/mm` a `16 micropasos` en sketches iniciales |
| **Velocidad / Aceleración nominal** | `50 mm/s` (`8000 pasos/s`) / `150 mm/s²` | Rango configurable: `5–150 mm/s`, `20–800 mm/s²` |
| **Corriente RMS de trabajo** | `400 mA` (estándar); hasta `800–1000 mA` con `C1/C2` | Requiere `100 µF / 35 V` en `VM` para `> 400 mA` |
| **Actuador del borrador** | Solenoide `12 V DC` + `BSS138` (`U7`) + módulo relé + diodo `1N4007` | Relé activo en `LOW` (`GPIO32` vía `U7`), `250 ms` de estabilización |
| **Sensores de límite** | `4 ×` finales de carrera `5 V` + conversor `BSS138` (`U6`, `5 V ↔ 3.3 V`) | `INPUT_PULLUP`, activos en `LOW`, triple lectura |
| **Controlador** | ESP32 DevKit (30 pines), doble núcleo `240 MHz` | Core 1: tiempo real; Core 0: HTTP + WebSocket |
| **Alimentación principal** | Fuente conmutada `24 V DC` (`110/220 VAC`) | Bucks `LM2596` a `12.0 V` y `5.0–5.1 V`; `3.3 V` del ESP32 |
| **Conectividad inalámbrica** | WiFi Dual (`WIFI_AP_STA`): AP `RobotPizarra-AP` + STA + mDNS | HTTP REST (`:80`), WebSocket RFC-6455 (`:81`), `robotpizarra.local` |
| **Aplicación móvil** | React Native + Expo SDK `~58.1.3` + TypeScript `~6.0.3` | Joystick, Mapa 2D, Escáner Homográfico PDF y Simulador |

![Arquitectura integral del sistema: potencia, ESP32 doble núcleo y aplicación móvil](assets/diagrama_arquitectura_sistema.svg "wide")

---

## 2. Subsistema Mecánico, Cinemática y Calibración

### 2.1 Deducción cinemática y resolución (`160 pasos/mm`)

Cada eje utiliza un motor NEMA 17 estándar de `200 pasos/vuelta` (`1.8°/paso`) acoplado a una **polea dentada GT2 de 20 dientes** con correa de paso `p = 2 mm`:

> **Avance por vuelta** = `20 dientes × 2 mm/diente` = **`40.0 mm/rev`**
>
> **Pasos por mm** = `(200 pasos/rev × N_micropasos) / 40.0 mm`

- **A 16 micropasos** (`prueba_movimiento.ino`, `prueba_autonoma.ino`): `200 × 16 / 40 = 80.0 pasos/mm`.
- **A 32 micropasos** (`rutina_borrado.ino`, `control_wifi_app.ino`): `200 × 32 / 40 = 160.0 pasos/mm` (resolución teórica de `0.00625 mm/paso`, con interpolación interna a `256` micropasos en el TMC5160).

![Esquema cinemático cartesiano del robot y disposición de sensores sobre la pizarra](assets/diagrama_cinematica_pizarra.svg "wide")

![Render CAD o plano mecánico de la estructura, transmisión por correa GT2 y tensores](fotos/render_cad_estructura.png)

![Fotografía de detalle del carro móvil, solenoide 12V y conjunto borrador](fotos/foto_carro_solenoide.jpg)

### 2.2 Verificación y calibración métrica en campo

1. Mida el ancho útil real libre entre `SW1 (X_MIN)` y `SW2 (X_MAX)`, y el alto útil entre `SW3 (Y_MIN)` y `SW4 (Y_MAX)`. Registre estos valores en `widthMm` (por defecto `1700 mm`) y `heightMm` (por defecto `700 mm`) desde la pestaña *Ajustes* o vía `POST /api/config`.
2. Ejecute un desplazamiento conocido (por ejemplo, `500 mm` en X desde *Desplazamiento Preciso* o `POST /api/cmd`) y mida la distancia real recorrida con cinta métrica. Si existe desviación mecánica por tensión de correa, recalcule:

> **Nuevo `stepsPerMm`** = `Valor actual × (Distancia comandada en mm / Distancia medida real en mm)`

3. Ajuste el paso de barrido en zigzag (`eraseStepMm`, por defecto `35.0 mm`) de acuerdo con el ancho efectivo de la felpa del borrador instalado, asegurando al menos un `15–20 %` de solapamiento entre pasadas consecutivas.

### 2.3 Archivos CAD y correspondencia con el prototipo físico (`CAD/`)

Los archivos mecánicos del proyecto se encuentran organizados en `CAD/`:

- **Ensamblaje principal (`CAD/V_Slot_Belt_and_Pinion_PROTOTYPE.f3z`):** modelo de referencia en Autodesk Fusion 360 con perfilería V-Slot/T-Slot (`5537T231`), ruedas con rodamientos `625-2Z` y geometría de transmisión.
- **Piezas de fabricación aditiva (`CAD/piezas_3d/`):** 25 archivos (`.3mf` y `.STL`) correspondientes a carros Y, tensores de correa X/Y, tapas, carcasas y encajes.
- **Sustitución del actuador (`SG90` → Solenoide `12 V`):** en el ensamblaje `.f3z` inicial figuraba un servomotor `SG90` al **lado derecho** (visto desde arriba), el cual fue descartado y **no se utiliza**. En el prototipo físico definitivo se utiliza activamente el **solenoide de `12 V DC`**, montado con idéntico principio de fijación en posición especular (**lado izquierdo** visto desde arriba), sin requerir remodelado completo en Fusion 360 al tratarse de una adaptación mecánica directa.

![Piezas mecánicas impresas en 3D del repositorio CAD](assets/piezas_3d_cad.png "wide")

![Disposición del carro móvil y actuador: prototipo físico (solenoide izquierdo) vs. referencia CAD (servo derecho)](assets/diagrama_carro_solenoide.svg "wide")

---

## 3. Subsistema Eléctrico y Electrónico (Esquemas Rev. 2)

### 3.1 Lista de Materiales (BOM)

| Designador | Componente | Especificación técnica | Cantidad | Función en el sistema |
|---|---|---|---|---|
| `PS1` | Fuente conmutada industrial | Entrada `110/220 VAC`, salida `24 V DC` | 1 | Bus principal `VM` para motores paso a paso |
| `U2` | Regulador Buck DC-DC | Módulo `LM2596` ajustado a **`12.0 V`** | 1 | Alimentación exclusiva del solenoide |
| `U3` | Regulador Buck DC-DC | Módulo `LM2596` ajustado a **`5.0–5.1 V`** | 1 | `VIN` ESP32, relé, finales de carrera y lado `HV` (`U6`, `U7`) |
| `U1` | Microcontrolador | `ESP32 DevKit` (30 pines) | 1 | Control tiempo real (Core 1) + WiFi/Web (Core 0) |
| `U4`, `U5` | Drivers paso a paso | `TMC5160T Pro V1.0` (`R_sense = 0.075 Ω`) | 2 | Control SPI de corriente y pasos para ejes X e Y |
| `M1`, `M2` | Motores paso a paso | `NEMA 17`, bipolar, `1.5 A`, `1.8°` | 2 | Tracción cartesiana en X e Y |
| `C1`, `C2` | Capacitores electrolíticos | `100 µF / 35 V` (baja ESR) | 2 | Desacoplo junto a `VM` de `U4` y `U5` |
| `U6` | Conversor de nivel lógico | Módulo bidireccional `BSS138` (4 canales) | 1 | Adaptación `5 V (HV)` ↔ `3.3 V (LV)` de finales |
| `U7` | Conversor de nivel lógico | Módulo bidireccional `BSS138` (4 canales) | 1 | Adaptación `3.3 V (D32)` ↔ `5 V` previo a entrada `IN` del relé `K1` |
| `SW1`–`SW4` | Finales de carrera | Módulos de 3 cables (`VCC`, `GND`, `SIG`) `5 V` | 4 | Límites `X_MIN`, `X_MAX`, `Y_MIN`, `Y_MAX` |
| `K1` | Módulo relé 1 canal | Bobina `5 V`, disparo activo en `LOW` | 1 | Conmutación de `12 V` hacia el solenoide |
| `L1` | Solenoide actuador | `12 V DC` | 1 | Subida/bajada del borrador contra la pizarra |
| `D1` | Diodo rectificador | `1N4007` (flyback) | 1 | Supresión de picos inductivos del solenoide |

### 3.2 Distribución de potencia y árbol de tensiones

```text
Red AC (110/220 VAC)
  └──► PS1 (24 V DC)
         ├──► VM de U4 (TMC5160 X) y U5 (TMC5160 Y) [+ C1/C2 100 uF / 35 V a GND]
         ├──► U2 (LM2596 → 12.0 V) ──► K1 (COM/NO) ──► L1 (Solenoide 12V) [// D1 1N4007]
         └──► U3 (LM2596 → 5.0–5.1 V)
                ├──► U1 (ESP32 VIN) ──► Regulador interno 3V3
                │                         ├──► VIO de U4 y U5
                │                         └──► LV de U6 y U7 (BSS138)
                ├──► VCC de SW1..SW4 (Finales de carrera)
                ├──► HV de U6 y U7 (BSS138)
                └──► VCC de K1 (Módulo relé)
GND común a todos los subsistemas (PS1, U2, U3, U1, U4, U5, U6, U7, SW1..SW4, K1, L1).
```

### 3.3 Tabla maestra de pines (Pinout oficial ESP32 DevKit — Rev. 2)

| Señal funcional | Pin ESP32 | Dirección / Tipo | Destino / Observación técnica |
|---|---|---|---|
| `MOSI` (SPI común) | **`D2` (GPIO2)** | Salida (`SW_SPI`) | `SDI` de `U4` y `U5`. *Pin de strapping*: desconectar si falla el flasheo USB. |
| `SCK` (SPI común) | **`D4` (GPIO4)** | Salida (`SW_SPI`) | `SCK` de `U4` y `U5`. |
| `MISO` (SPI común) | **`D23` (GPIO23)** | Entrada (`SW_SPI`) | `SDO` de `U4` y `U5`. |
| `CS_X` (Driver 1) | **`D17` (GPIO17)** | Salida | `CSN` de `U4` (activo `LOW`, pausa `2 µs`). |
| `STEP_X` (`STP1`) | **`D5` (GPIO5)** | Salida | `STEP` de `U4` (*strapping*, funciona normalmente en operación). |
| `DIR_X` (`DIR1`) | **`D18` (GPIO18)** | Salida | `DIR` de `U4`. |
| `CS_Y` (Driver 2) | **`D22` (GPIO22)** | Salida | `CSN` de `U5` (activo `LOW`, pausa `2 µs`). |
| `STEP_Y` (`STP2`) | **`D19` (GPIO19)** | Salida | `STEP` de `U5`. |
| `DIR_Y` (`DIR2`) | **`D21` (GPIO21)** | Salida | `DIR` de `U5`. |
| `FC_XMIN` | **`D25` (GPIO25)** | `INPUT_PULLUP` | `LV1` de `U6` ← `SW1` (X mín.). Activo en **`LOW`**. |
| `FC_XMAX` | **`D26` (GPIO26)** | `INPUT_PULLUP` | `LV2` de `U6` ← `SW2` (X máx.). Activo en **`LOW`**. |
| `FC_YMIN` | **`D14` (GPIO14)** | `INPUT_PULLUP` | `LV3` de `U6` ← `SW3` (Y mín.). Activo en **`LOW`**. |
| `FC_YMAX` | **`D13` (GPIO13)** | `INPUT_PULLUP` | `LV4` de `U6` ← `SW4` (Y máx.). Activo en **`LOW`**. |
| `RELE_IN` | **`D32` (GPIO32)** | Salida | `LV1` de `U7` (`BSS138`) → `HV1` → `IN` de `K1`. Activo en **`LOW`** (`LOW` = abajo/borrando, `HIGH` = arriba). |
| `EN` (ambos drivers) | *No va al ESP32* | Puenteado a `GND` | Drivers siempre habilitados por hardware; se apagan por SPI con `toff(0)`. |
| `CLK` (ambos drivers) | *Sin conectar* | `NC` | Los TMC5160 usan su reloj interno. |

### 3.4 Restricciones críticas de diseño eléctrico y lecciones aprendidas

> [!CAUTION]
> **1. Prohibición absoluta de usar `GPIO12` (`D12`) con el conversor `BSS138`:**
> Las resistencias *pull-up* internas de `10 kΩ` a `3.3 V` del módulo `BSS138` fuerzan `GPIO12` en nivel `HIGH` durante el encendido. En el ESP32, `GPIO12` (`MTDI`) selecciona el voltaje de la memoria flash (`VDD_SDIO`): si está en `HIGH`, la flash pasa a `1.8 V` e impide el arranque (`boot:0x32` / `invalid header: 0xffffffff`). Por esta razón se desoldó `D12` en prototipo y se prohibió su uso en firmware y esquemas.

> [!CAUTION]
> **2. Ajuste previo de los convertidores `LM2596` y protección de alimentación:**
> - Ajuste el potenciómetro de `U2` (`12.0 V`) y `U3` (`5.0–5.1 V`) con multímetro **antes de conectar cualquier carga** (de fábrica pueden entregar un voltaje cercano a los `24 V` de entrada y destruir el ESP32).
> - **No alimente el ESP32 por USB y por `VIN (5 V)` simultáneamente**, salvo que verifique que la placa DevKit posee diodo de aislamiento en el riel `VBUS`.

> [!WARNING]
> **3. Capacitores en `VM` para corrientes superiores a `400 mA`:**
> En pruebas sin capacitores de `100 µF / 35 V` en `VM`, al configurar `1000 mA` los TMC5160T Pro se reiniciaban al primer paso (`GSTAT rst=1`, `toff=0`). Con `400 mA` el sistema es estable; para subir corriente a `800–1000 mA` deben estar soldados `C1` y `C2` (`100 µF / 35 V`) físicamente junto a `VM` y `GND` de cada driver.

> [!WARNING]
> **4. Polaridad del diodo flyback `1N4007` (`D1`):**
> `D1` debe ir **en paralelo con el solenoide (`L1`)**: el cátodo (banda blanca/plateada) al borne positivo (`SOL_POS`, salida `NO` del relé `K1`) y el ánodo a `GND`. Nunca conecte el diodo directamente entre el bus `+12 V` permanente y `GND` (provocaría un cortocircuito franco).

> [!NOTE]
> **5. Bus `SW_SPI` y temporización de Chip Select (`CS`):**
> A `240 MHz`, el SPI por hardware estándar puede violar el tiempo mínimo de pulso alto `t_CSH ≥ 177 ns` del TMC5160. El firmware implementa `SW_SPI` sobrescribiendo `TMC2130Stepper::switchCSpin(bool state)` con `delayMicroseconds(2)` y valida obligatoriamente `test_connection() == 0 && version() == 0x30`. Asimismo, verifique con multímetro la continuidad de cada bobina del motor (`A1–A2` y `B1–B2`) antes de energizar `24 V`.

### 3.5 Esquemas eléctricos oficiales (KiCad 10, Rev. 2 — 0 errores ERC)

<figure class="fig fig-schema">
<img src="assets/robot_borrador.svg" alt="Hoja 1 de 2: Diagrama de bloques y etiquetas de red (Rev. 2)" />
<figcaption>Figura 3.1 — Hoja 1 de 2: Diagrama de bloques y conexiones por etiquetas (Esquema/robot_borrador.kicad_sch, Rev. 2).</figcaption>
</figure>

<figure class="fig fig-schema">
<img src="assets/robot_borrador-Hoja 2 - Cableado.svg" alt="Hoja 2 de 2: Esquema completo de cableado punto a punto y alimentación (Rev. 2)" />
<figcaption>Figura 3.2 — Hoja 2 de 2: Esquema completo de cableado punto a punto (Esquema/cableado.kicad_sch, Rev. 2).</figcaption>
</figure>

![Fotografía interna de la carcasa electrónica: ESP32, TMC5160T Pro, BSS138, bucks LM2596 y relé](fotos/foto_caja_electronica.jpg)

---

## 4. Arquitectura de Firmware (`Mov/control_wifi_app`)

El firmware definitivo reside en `Robot/Mov/control_wifi_app/control_wifi_app.ino` junto con las definiciones compartidas en `robot_types.h`. Para evitar que el tráfico HTTP/WebSocket provoque pérdida de pasos o tirones en los motores, la ejecución se divide estrictamente entre los dos núcleos del ESP32:

| Núcleo | Tarea / Función | Responsabilidades exclusivas | Mecanismo de sincronización |
|---|---|---|---|
| **Core 1** | `setup()` y `loop()` | `AccelStepper` (generación de pulsos), `SW_SPI` hacia ambos `TMC5160T Pro`, lectura antirrebote (triple muestreo) de los 4 finales de carrera, control del relé `D32`, máquina de estados de movimiento, *watchdog* `JOG` (`350 ms`) y consola serie (`115200`). | Lee comandos desde `gCmdQueue` (cola FreeRTOS de `16` elementos), lee `gCfg` bajo `gCfgMux` y publica estado cada `40 ms` en `gTel` bajo `gTelMux`. |
| **Core 0** | `commTask()` (pila `8192 B`) | WiFi Dual (`WIFI_AP_STA`), mDNS (`robotpizarra.local`), servidor HTTP REST (`:80`), servidor WebSocket RFC-6455 (`:81`, SHA-1 + Base64 autocontenidos, hasta `4` clientes) y difusión periódica de telemetría cada `100 ms` (`10 Hz`). | Encola comandos mediante `enqueueCommand()`. Si recibe `stop`, activa `gEmergencyStopFlag = true` y limpia la cola de inmediato (`xQueueReset`). |

### 4.1 Máquina de estados principal y secuencias críticas

- **Estados (`RobotState`):** `ST_IDLE`, `ST_JOG`, `ST_GOTO`, `ST_HOMING`, `ST_ERASE`, `ST_PAUSED`, `ST_ALARM`.
- **Seguridad en arranque (`setup()`):** Antes de configurar `pinMode(PIN_SOLENOIDE, OUTPUT)`, escribe `SOLENOIDE_ARRIBA` (`HIGH`) para impedir un pulso espurio que baje el borrador al energizar el relé.
- **Homing de doble velocidad (`stepHomingState`):**
  1. Levanta el solenoide y espera `250 ms` (`SOLENOID_SETTLE_MS`).
  2. Busca `X_MIN` (`D25`) a `-25 mm/s`; retrocede `+4 mm`; realiza aproximación lenta de precisión a `-8 mm/s`; libera `+2 mm` y fija `X = 0`.
  3. Repite exactamente la misma secuencia en el eje Y con `Y_MIN` (`D14`), fija `Y = 0` y marca `gHomed = true` (habilitando `softLimits`). Tiene protección por *timeout* espacial (`widthMm + 150 mm` / `heightMm + 150 mm`) que dispara `executeEmergencyStop()`.
- **Borrado en zigzag no bloqueante (`stepEraseState`):** Alterna el sentido en X (`gEraseGoRight`) avanzando `gEraseStep` en Y entre `[x1..x2, y1..y2]`, actualiza el porcentaje `0–95 %` por pasada y retorna al origen `(0, 0)` con el borrador levantado (`100 %`). Soporta `pause` (levanta el solenoide y guarda la sub-fase exacta) y `resume`.
- **Protección en `JOG`:** Si transcurren más de `350 ms` (`JOG_WATCHDOG_MS`) sin recibir paquetes de velocidad desde la app, fuerza `vx = vy = 0` con rampa de desaceleración suave. Si durante `JOG` o `ERASE` se activa un final de carrera en el sentido del movimiento, levanta el solenoide automáticamente y detiene el avance.

### 4.2 Parámetros persistentes en Flash NVS (`Preferences`, namespace `"robotcfg"`)

| Clave NVS | Campo JSON / Struct | Valor por defecto | Rango sanitizado en firmware |
|---|---|---|---|
| `sta_ssid` / `sta_pass` | `staSsid` / `staPass` | `""` / `""` | Hasta `63` caracteres |
| `ap_ssid` / `ap_pass` | `apSsid` / `apPass` | `"RobotPizarra-AP"` / `"12345678"` | Clave mínimo `8` caracteres |
| `width_mm` | `widthMm` | `1700.0` mm | `100.0` – `5000.0` mm |
| `height_mm` | `heightMm` | `700.0` mm | `100.0` – `3000.0` mm |
| `steps_mm` | `stepsPerMm` | `160.0` pasos/mm | `10.0` – `1000.0` pasos/mm |
| `max_spd` | `maxSpeedMmS` | `50.0` mm/s | `5.0` – `150.0` mm/s |
| `accel` | `accelMmS2` | `150.0` mm/s² | `20.0` – `800.0` mm/s² |
| `curr_ma` | `currentMa` | `400` mA | `200` – `1200` mA |
| `erase_step` | `eraseStepMm` | `35.0` mm | `10.0` – `150.0` mm |
| `inv_x` / `inv_y` | `invertX` / `invertY` | `false` / `false` | Booleano |
| `soft_lim` | `softLimits` | `true` | Booleano (activo cuando `homed == true`) |

### 4.3 Sketches auxiliares de prueba y diagnóstico en `Mov/`

| Carpeta | Propósito | Micropasos / Parámetros clave |
|---|---|---|
| `Mov/prueba_movimiento/` | Diagnóstico interactivo por Monitor Serie (`115200`): `c` (SPI), `q` (cuadrado `100×100`), `z` (zigzag `200×100`), `h` (origen), `x` (paro), `e` (reactivar). | `16` micropasos (`80 pasos/mm`), `30 mm/s`, sin finales de carrera. |
| `Mov/prueba_autonoma/` | Misma prueba autónoma al encender (sin conexión USB). | `16` micropasos (`80 pasos/mm`). |
| `Mov/rutina_borrado/` | Firmware reconstruido desde flash (`2026-12-05`): espera `10 s`, vaivén `5 mm` y barrido zigzag autónomo de `200×100 mm` con solenoide `D32` y finales `D25/D26/D14/D13`. | `32` micropasos (`160 pasos/mm`), `50 mm/s`, `150 mm/s²`. |

---

## 5. Protocolo de Comunicaciones (HTTP REST + WebSocket RFC-6455)

### 5.1 Endpoints HTTP (Puerto `80`, con soporte CORS)

| Método y Ruta | Descripción | Cuerpo / Respuesta |
|---|---|---|
| `GET /api/status` | Telemetría instantánea del robot. | JSON completo de estado (coordenadas, drivers, finales, WiFi, progreso). |
| `GET /api/config` | Lee la configuración persistida en NVS (sin exponer la contraseña `staPass`, devuelve `hasStaPass`). | JSON de `RobotConfig`. |
| `POST /api/config` | Actualiza uno o varios parámetros de `RobotConfig`, guarda en NVS y ejecuta `CMD_APPLY_CONFIG`. Si recibe `"reconnectWifi": true`, reinicia el enlace WiFi STA. | JSON parcial de `RobotConfig` → devuelve config actualizada. |
| `POST /api/cmd` | Respaldo HTTP para enviar cualquier comando JSON cuando WebSocket no esté disponible. | JSON de comando → devuelve JSON de estado. |

### 5.2 Canal WebSocket en tiempo real (Puerto `81`)

- **Telemetría saliente (`ESP32 → App` cada `100 ms`):**

```json
{
  "state": "ERASE",
  "x": 950.0,
  "y": 445.0,
  "solenoidDown": true,
  "motorsEnabled": true,
  "homed": true,
  "drivers": { "x": true, "y": true },
  "limits": { "xMin": false, "xMax": false, "yMin": false, "yMax": false },
  "progress": 65,
  "board": { "w": 1700, "h": 700, "step": 35.0 },
  "wifi": { "staConnected": true, "staIp": "192.168.43.52", "apIp": "192.168.4.1", "staSsid": "Hotspot_Docente" },
  "msg": "Iniciando borrado en zigzag..."
}
```

- **Comandos entrantes (`App → ESP32` por WebSocket o `POST /api/cmd`):**

| Comando JSON | Descripción |
|---|---|
| `{"cmd":"stop"}` | Paro de emergencia inmediato (`CMD_STOP`), limpia cola, sube solenoide y apaga `toff=0`. |
| `{"cmd":"jog","vx":35.0,"vy":-15.0}` | Velocidad continua en `mm/s` (sujeta a *watchdog* de `350 ms`). |
| `{"cmd":"goto","x":850,"y":350}` | Movimiento absoluto a coordenada `(x, y)` en `mm`. |
| `{"cmd":"home"}` | Inicia secuencia `Homing` en X e Y usando `SW1` y `SW3`. |
| `{"cmd":"set_zero"}` | Fija la posición actual como `(0, 0)` y marca `homed = true`. |
| `{"cmd":"erase","x1":0,"y1":0,"x2":1700,"y2":700,"step":35}` | Inicia barrido zigzag en la zona rectangular indicada. |
| `{"cmd":"pause"}` / `{"cmd":"resume"}` | Pausa (levantando el solenoide) o reanuda el borrado. |
| `{"cmd":"solenoid","down":true}` | Activa (`true`) o desactiva (`false`) el relé del solenoide. |
| `{"cmd":"motors","on":true}` | Energiza (`toff=4`) o libera (`toff=0`) ambos drivers. |
| `{"cmd":"check_drivers"}` | Reconfigura drivers y verifica `version() == 0x30` por SPI. |

> [!NOTE]
> **Consola de depuración por puerto serie (`115200 baudios`):** Enviar `'s'` o `'S'` imprime en el Monitor Serie el JSON actual de estado; enviar `'x'` o `'X'` dispara inmediatamente el paro de emergencia.

---

## 6. Arquitectura de la Aplicación Móvil (`AppMovil`)

Desarrollada en **React Native + Expo (`~58.1.3`) + TypeScript (`~6.0.3`)** bajo `Robot/AppMovil/`:

| Archivo | Rol en la arquitectura |
|---|---|
| `App.tsx` | Contenedor principal (`SafeAreaProvider`), barra superior `TopStatusBar` y navegación por 4 pestañas. |
| `src/services/RobotContext.tsx` | Cliente WebSocket (`ws://<host>:81`) con reconexión automática (`2.5 s`), fallback HTTP (`POST /api/cmd`), persistencia local (`AsyncStorage`) y **Simulador Virtual** completo en tiempo real. |
| `src/services/ScannerStorageContext.tsx` | Persistencia local de sesiones por clase/tema, almacenamiento de imágenes JPEG en `FileSystem`, generación de PDF multipágina (`expo-print`) y exportación (`expo-sharing`). |
| `src/components/VirtualJoystick.tsx` | Joystick analógico táctil (`PanResponder`) con restricción opcional de ejes (`free`, `x`, `y`). |
| `src/components/WhiteboardProcessorModal.tsx` | Motor de visión por computador en `WebView` HTML5 Canvas (homografía proyectiva + filtros de pizarra). |
| `src/screens/*.tsx` | Vistas de `ControlScreen`, `BoardMapScreen`, `ScannerDriveScreen` y `SettingsScreen`. |

### Algoritmo de corrección de perspectiva y filtro *Pizarra Limpia*

Dentro de `WhiteboardProcessorModal.tsx`, el procesamiento ocurre completamente en el dispositivo (sin servidores externos):
1. **Homografía proyectiva inversa (`8 × 8`):** A partir de las 4 esquinas seleccionadas por el usuario `(xᵢ, yᵢ)` y las dimensiones rectificadas `(dstW, dstH)` (limitadas a `1600 px` en su lado mayor), `computeHomography()` resuelve el sistema lineal `A · h = b` mediante eliminación gaussiana con pivoteo parcial (`solveLinear8`) e interpola bilinealmente cada píxel `(u, v)` desde la imagen original.
2. **Normalización adaptativa de iluminación:** Submuestrea la imagen rectificada (`1/18` de resolución), aplica desenfoque (`blur(3px)`) para estimar el fondo de iluminación local `(bgR, bgG, bgB)` y normaliza cada píxel multiplicando `(C / bgC) × 255`, eliminando sombras y viñeteado del aula.
3. **Filtro `clean` (*Pizarra Limpia*):** Los píxeles con luminancia superior al umbral `whiteGate` y baja saturación cromática se llevan a blanco puro `(255, 255, 255)`, mientras que los trazos de marcador conservan su color con ganancia reforzada (`1.25 × strength`). El modo `bw` binariza/suaviza en escala de grises de alto contraste.

---

## 7. Compilación, Flasheo, Respaldo Flash y Mantenimiento

### 7.1 Compilación y carga del firmware ESP32

1. Instale en **Arduino IDE** (o `arduino-cli`) el soporte de placas **ESP32** (`arduino-esp32`) y las librerías **`TMCStepper`** (teemuatlut) y **`AccelStepper`** (Mike McCauley).
2. Abra `Robot/Mov/control_wifi_app/control_wifi_app.ino`, seleccione placa **ESP32 Dev Module** y puerto COM correspondiente.
3. **Importante:** Al usar `GPIO2` como `MOSI` (pin de *strapping*), si `esptool` no logra entrar en modo bootloader o falla la escritura, **desconecte temporalmente el cable de `D2` (`MOSI`)**, cargue el firmware y vuelva a conectarlo.

### 7.2 Respaldo y restauración binaria de Flash (4 MB)

El repositorio incluye una imagen binaria completa de respaldo en `Robot/Backup_ESP32/esp32_flash_4MB.bin` (`4,194,304 bytes`). Para restaurarla o extraer un nuevo respaldo usando `esptool`:

```powershell
# Crear un nuevo respaldo completo de 4 MB desde el ESP32
python -m esptool --chip esp32 --port COMx --baud 460800 read_flash 0x0 0x400000 Backup_ESP32/esp32_flash_4MB.bin

# Restaurar la flash completa (4 MB) en un ESP32 DevKit de reemplazo
python -m esptool --chip esp32 --port COMx --baud 460800 write_flash -z 0x0 Backup_ESP32/esp32_flash_4MB.bin
```

### 7.3 Ejecución y verificación de la App Móvil (`AppMovil`)

```powershell
cd Robot\AppMovil
npx tsc --noEmit      # Verificación estática de tipos TypeScript
npx expo start        # Inicia el servidor Metro para probar en Expo Go
```

### 7.4 Plan de mantenimiento preventivo

| Frecuencia | Elemento | Tarea técnica recomendada |
|---|---|---|
| **Semanal** | Almohadilla borrador y superficie | Limpiar o sustituir la felpa; limpiar el acrílico con paño suave para evitar acumulación de tinta seca. |
| **Quincenal** | Correas GT2 y poleas `20T` | Verificar tensión uniforme de las correas, estado de los prisioneros de polea y desplazamiento suave con motores en `OFF`. |
| **Mensual** | Finales de carrera (`SW1`–`SW4`) | Probar disparo manual observando las píldoras en *Control* (`D25/D26/D14/D13`) y verificar fijación mecánica en los topes. |
| **Trimestral** | Electrónica y borneras (`PS1`, `U2`, `U3`) | Medir con multímetro los rieles `+24 V`, `+12.0 V` y `+5.0–5.1 V`; revisar apriete de borneras, presencia de `C1/C2` y estado del diodo `D1`. |

### 7.5 Matriz técnica de diagnóstico y resolución de fallas (*Troubleshooting*)

| Falla / Código de diagnóstico | Causa raíz probable | Procedimiento técnico de verificación y solución |
|---|---|---|
| Driver reporta `0xFF` en `Test SPI` | Falla en `MISO (D23)`, `CS (D17/D22)` o falta `VIO (3.3 V)` | Medir `3.3 V` en pin `VIO` del driver; comprobar continuidad de `D2`, `D4`, `D23` y `CS`. |
| Driver reporta `0x00` en `Test SPI` | Falta `VM (24 V)` o tierra no común | Medir `24 V` en `VM` de `U4`/`U5` y continuidad de `GND` entre fuente `PS1`, drivers y ESP32. |
| Driver se reinicia al dar el primer paso (`GSTAT rst=1`) | Caída transitoria en `VM` sin capacitores | Verificar que `currentMa <= 400 mA` si faltan `C1/C2`, o soldar `100 µF / 35 V` junto a `VM` de cada driver. |
| ESP32 no arranca al conectar `BSS138` (`boot:0x32`) | Canal conectado erróneamente a `GPIO12` | Confirmar que ningún canal de `U6` esté conectado a `D12`; usar exclusivamente `D25, D26, D14, D13`. |
| Fallo al flashear por USB (`Failed to connect`) | Pin de *strapping* `D2 (MOSI)` retenido | Desconectar temporalmente `D2 (MOSI)` durante el flasheo o mantener presionado `BOOT` en el DevKit. |
| Solenoide queda bajado o no acciona | Polaridad lógica o alimentación `12 V` | Confirmar `D32` activo en `LOW`, salida `12.0 V` en `U2`, y orientación correcta de `D1 (1N4007)` en paralelo con `L1`. |
| Eje se mueve en dirección opuesta al `Homing` | Polaridad de bobina o inversión de eje | Activar `invertX` / `invertY` en *Ajustes* (guardado en NVS) o invertir una bobina del motor con el equipo apagado. |
