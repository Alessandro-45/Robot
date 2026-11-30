# Robot borra-pizarras tipo CNC

Robot cartesiano de dos ejes que recorre una pizarra blanca y la borra de forma automática. Un carro con un borrador se mueve en X e Y con motores paso a paso. Un solenoide baja el borrador contra la pizarra o lo levanta. Más adelante el robot se va a controlar desde una app móvil por WiFi.

## Características

- **Área de trabajo:** 1.7 m (X) × 0.7 m (Y)
- **Cinemática:** cartesiana, con un motor por eje
- **Controlador:** ESP32 DevKit (30 pines)
- **Motores:** 2× NEMA 17 de 1.5 A
- **Drivers:** 2× TMC5160T Pro, configurados por SPI
- **Finales de carrera:** 4 (mínimo y máximo en cada eje), conectados al ESP32 mediante un convertidor de nivel BSS138 de 5 V a 3.3 V
- **Actuador del borrador:** solenoide de 12 V activado por un módulo relé, con diodo flyback 1N4007
- **Transmisión:** correa GT2 con polea de 20 dientes (supuesto provisional: 80 pasos/mm a 16 micropasos)

## Alimentación

```
Fuente 24 V ──┬── VM de los TMC5160 (X e Y)
              ├── LM2596 → 12 V ── relé ── solenoide
              └── LM2596 → 5 V ─── ESP32 (VIN), finales de carrera, relé, convertidor de nivel (HV)
ESP32 3V3 ────── VIO de los drivers, convertidor de nivel (LV)
GND común a todo el sistema
```

> ⚠️ Ajusta el voltaje de salida de cada LM2596 con un multímetro **antes** de conectarle carga.

## Estructura del repositorio

```
Esquema/                        Proyecto KiCad 10 del sistema electrónico
  robot_borrador.kicad_pro      Proyecto principal
  robot_borrador.kicad_sch      Hoja 1: diagrama de bloques
  cableado.kicad_sch            Hoja 2: esquema de cableado (ERC sin errores)
  robot_borrador.pdf            PDF con las dos hojas
  Robot.kicad_sym               Biblioteca de símbolos propia
  generar_esquema.py            Script que genera las dos hojas del esquema
  generar_cableado.py           Lo usa generar_esquema.py para generar la hoja 2
Mov/
  NOTAS_PROYECTO.md             Notas técnicas, pines del ESP32 y bitácora
  prueba_movimiento/            Sketch de Arduino para probar el movimiento
  prueba_autonoma/              Misma prueba, arranca sola al encender (sin USB)
```

Volver a ejecutar `generar_esquema.py` **sobrescribe** las dos hojas del esquema, y se pierden los cambios hechos a mano en KiCad.

## Sketch de prueba de movimiento

`Mov/prueba_movimiento/prueba_movimiento.ino` comprueba la comunicación SPI con los drivers y ejecuta rutinas de prueba.

**Librerías necesarias** (gestor de librerías del IDE de Arduino):
- [TMCStepper](https://github.com/teemuatlut/TMCStepper)
- [AccelStepper](https://www.airspayce.com/mikem/arduino/AccelStepper/)

**Comandos** desde el Monitor Serie, a 115200 baudios:

| Tecla | Acción |
|---|---|
| `c` | Volver a comprobar la comunicación con los drivers |
| `q` | Rutina cuadrado (100 × 100 mm) |
| `z` | Rutina zigzag (200 × 100 mm, pasadas cada 20 mm) |
| `h` | Volver al origen (0, 0) |
| `x` | Paro: corta la corriente de los motores |
| `e` | Reactivar los motores después de un paro |

> El sketch todavía no lee los finales de carrera. El origen es la posición del carro al encender. Antes de probar, colócalo lejos de los bordes: al menos 25 cm libres en +X y 15 cm en +Y.

La asignación completa de pines está en [`Mov/NOTAS_PROYECTO.md`](Mov/NOTAS_PROYECTO.md).

## Estado

- [x] Esquema eléctrico de potencia y control
- [x] Sketch de prueba de movimiento
- [ ] Confirmar la polea real y calibrar los pasos/mm
- [ ] Homing con finales de carrera
- [ ] Control del solenoide en las rutinas de borrado
- [ ] Comunicación WiFi con la app móvil

## Licencia

Distribuido bajo la licencia MIT. Consulta [`LICENSE`](LICENSE).
