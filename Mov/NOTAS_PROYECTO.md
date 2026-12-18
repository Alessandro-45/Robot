# Robot borra-pizarras — Notas para el informe

## Hardware
- **Controlador:** ESP32 DevKit (30 pines)
- **Drivers:** 2x TMC5160T Pro V1.0 (D/C 2024.07.23), configurados por SPI
  - Driver 1 → eje X, Driver 2 → eje Y
  - VM = 24 V directo de la fuente, VIO = 3.3 V (desde 3V3 del ESP32)
  - EN de ambos puenteados entre sí y conectados a GND (siempre habilitados; se apagan por software con `toff=0`)
  - CLK sin conectar (reloj interno)
  - R_sense = 0.075 Ω
- **Motores:** 2x NEMA 17, 1.5 A
- **Cinemática:** cartesiana (un motor por eje)
- **Área útil:** 1.7 m en X × 0.7 m en Y
- **Transmisión:** polea confirmada GT2 de 20 dientes (paso 2 mm, 40 mm/vuelta → 80 pasos/mm a 16 micropasos en `prueba_movimiento`/`prueba_autonoma`; 160 pasos/mm a 32 micropasos en `rutina_borrado` y `control_wifi_app`)
- **Finales de carrera:** 4 (2 por eje, mín. y máx.), módulos de 3 cables alimentados a 5 V → convertidor de nivel BSS138 de 4 canales (HV = 5 V, LV = 3.3 V) hacia el ESP32.
- **Actuador del borrador:** solenoide de 12 V, accionado por un módulo relé sencillo de 5 V (`K1`) precedido por un 2.º convertidor de nivel `BSS138` (`U7`, adapta `D32` de 3.3 V a 5 V). Diodo flyback (1N4007) en paralelo con el solenoide: cátodo (banda) al borne + del solenoide (lado NO del relé), ánodo a GND. Nunca directo entre +12 V y GND (sería un corto).

## Alimentación
- Fuente conmutada de 24 V:
  - → VM de ambos TMC5160 (directo)
  - → Buck LM2596 24→12 V → contacto COM/NO del relé → solenoide
  - → Buck LM2596 24→5 V → VIN del ESP32, VCC de los finales de carrera, HV del convertidor de nivel, VCC del módulo relé
- 3V3 del ESP32 → VIO de los drivers y LV del convertidor de nivel
- GND común a todo
- **Ajustar el potenciómetro de cada LM2596 con multímetro ANTES de conectar la carga** (de fábrica sale a cualquier voltaje).
- **Comunicación con app móvil:** WiFi (fase posterior)

## Asignación de pines del ESP32
| Señal | GPIO |
|---|---|
| MOSI (común) | D2 |
| SCK (común) | D4 |
| MISO (común) | D23 |
| CS1 (driver 1 / X) | D17 |
| STP1 | D5 |
| DIR1 | D18 |
| CS2 (driver 2 / Y) | D22 |
| STP2 | D19 |
| DIR2 | D21 |
| Final X mín | D25 |
| Final X máx | D26 |
| Final Y mín | D14 |
| Final Y máx | D13 |
| Relé solenoide (IN) | D32 (vía 2.º BSS138 `U7` → `IN` de `K1`) |

> Nota: esta tabla refleja el pinout real cargado en el ESP32 (`Mov/rutina_borrado/rutina_borrado.ino` y `Mov/control_wifi_app/control_wifi_app.ino`, finales con `INPUT_PULLUP` activos en `LOW` y relé activo en `LOW`). El esquema en `Esquema/` (Rev. 2) está sincronizado con este pinout y con el montaje físico real (`D25/D26/D14/D13` vía `U6` y `D32` vía 2.º `BSS138` `U7` inmediatamente antes del módulo relé `K1`).

## Observaciones técnicas
- GPIO2 y GPIO5 son pines de *strapping* del ESP32. Funcionan, pero si alguna vez falla la carga del programa, desconectar MOSI (D2) durante la carga.
- **No usar GPIO12 (D12) con el convertidor BSS138:** sus resistencias pull-up internas de 10 kΩ a 3.3 V ponen D12 en ALTO al arrancar, lo que cambia el voltaje de la flash (`VDD_SDIO`) a 1.8 V y bloquea el arranque (`boot:0x32` / `invalid header: 0xffffffff`).
- Los sketches usan **SPI por software (`SW_SPI`)** con pausa de `2 µs` en `CS` (`switchCSpin`) para respetar el tiempo mínimo `t_CSH` (≥177 ns) del TMC5160 en el ESP32 a 240 MHz, y validan estrictamente `version == 0x30`.
- En pruebas sin condensadores de `100 µF` en `VM`, a `1000 mA` los TMC5160 se reiniciaban al primer paso (`GSTAT rst=1`, `toff=0`); con `400 mA` funcionan estables. Instalar los `100 µF / 35 V` junto a `VM` antes de subir a `800–1000 mA`.

## Esquema
- Proyecto KiCad 10: `CEPI/Esquema/robot_borrador.kicad_pro`. PDF con ambas hojas: `robot_borrador.pdf`.
  - Hoja 1 (`robot_borrador.kicad_sch`): diagrama de bloques con etiquetas de red (solo documentación, fuera del BOM).
  - Hoja 2 (`cableado.kicad_sch`): esquema de cableado; señales con cable y alimentación con símbolos estándar. ERC sin errores y netlist verificada.
  - Generados con `generar_esquema.py` (llama a `generar_cableado.py`). Volver a ejecutarlo SOBRESCRIBE ambas hojas.

## Estado / bitácora
- 2026-12-18: Confirmada polea GT2 de 20 dientes (`160 pasos/mm` a 32 micropasos), sincronizado el esquema KiCad (`Esquema/`, Rev. 2) con el pinout real (`D25/D26/D14/D13` y `D32`) y generados los Manuales de Usuario y Técnico (`Manuales/`).
- 2026-12-13: Respaldada la flash completa del ESP32 (`Backup_ESP32/esp32_flash_4MB.bin`) y reconstruido `Mov/rutina_borrado/rutina_borrado.ino` desde el firmware compilado el 2026-12-05 (`arduino-esp32 3.3.12`): 32 micropasos (160 pasos/mm), 50 mm/s, 150 mm/s², finales `D25/D26/D14/D13` (`INPUT_PULLUP`, activos en `LOW` con triple lectura), solenoide en `D32` (activo en `LOW`) y rutina zigzag de 200 × 100 mm.
- 2026-11-29: Primera prueba exitosa de movimiento en ambos ejes con `prueba_autonoma.ino` (`SW_SPI`, `version=0x30`, `400 mA`, `STP`/`DIR`/`EN`/`sd_mode` verificados). Desoldado `D12` del BSS138 por conflicto de *strapping*.
- 2026-11-24: Definidos VM = 24 V, alimentación con dos LM2596 (12 V y 5 V), pines de finales de carrera y relé del solenoide.
- 2026-11-12: Sketch de prueba `prueba_movimiento/` (comprobación SPI + rutinas cuadrado y zigzag).
