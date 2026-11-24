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
- **Transmisión:** polea por confirmar (en el código se supone GT2 de 20 dientes → 80 pasos/mm a 16 micropasos)
- **Finales de carrera:** 4 (2 por eje, mín. y máx.), módulos de 3 cables alimentados a 5 V → convertidor de nivel BSS138 de 4 canales (HV = 5 V, LV = 3.3 V) hacia el ESP32.
- **Actuador del borrador:** solenoide de 12 V, accionado por un módulo relé sencillo (solo encendido/apagado, sin PWM). Diodo flyback (1N4007) en paralelo con el solenoide: cátodo (banda) al borne + del solenoide (lado NO del relé), ánodo a GND. Nunca directo entre +12 V y GND (sería un corto).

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
| Final X mín | D32 |
| Final X máx | D33 |
| Final Y mín | D25 |
| Final Y máx | D26 |
| Relé solenoide (IN) | D27 |

## Observaciones técnicas
- GPIO2 y GPIO5 son pines de *strapping* del ESP32. Funcionan, pero si alguna vez falla la carga del programa, desconectar MOSI (D2) durante la carga.
- El SPI por hardware del ESP32 se remapea a estos pines con `SPI.begin(SCK, MISO, MOSI)`.

## Esquema
- Proyecto KiCad 10: `CEPI/Esquema/robot_borrador.kicad_pro`. PDF con ambas hojas: `robot_borrador.pdf`.
  - Hoja 1 (`robot_borrador.kicad_sch`): diagrama de bloques con etiquetas de red (solo documentación, fuera del BOM).
  - Hoja 2 (`cableado.kicad_sch`): esquema de cableado; señales con cable y alimentación con símbolos estándar. ERC sin errores y netlist verificada.
  - Generados con `generar_esquema.py` (llama a `generar_cableado.py`). Volver a ejecutarlo SOBRESCRIBE ambas hojas.

## Estado / bitácora
- 2026-11-24: Definidos VM = 24 V, alimentación con dos LM2596 (12 V y 5 V), pines de finales de carrera y relé del solenoide.
- 2026-11-12: Sketch de prueba `prueba_movimiento/` (comprobación SPI + rutinas cuadrado y zigzag).
