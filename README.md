# Robot borra-pizarras tipo CNC

Robot cartesiano de dos ejes que recorre una pizarra blanca y la borra de forma automática. Un carro con un borrador se mueve en X e Y con motores paso a paso. Un solenoide baja el borrador contra la pizarra o lo levanta. Más adelante el robot se va a controlar desde una app móvil por WiFi.

## Características

- **Área de trabajo:** 1.7 m (X) × 0.7 m (Y)
- **Cinemática:** cartesiana, con un motor por eje
- **Controlador:** ESP32 DevKit (30 pines)
- **Motores:** 2× NEMA 17 de 1.5 A
- **Drivers:** 2× TMC5160T Pro, configurados por SPI
- **Finales de carrera:** 4 (mínimo y máximo en cada eje), conectados al ESP32 mediante un convertidor de nivel BSS138 de 5 V a 3.3 V
- **Actuador del borrador:** solenoide de 12 V activado por un módulo relé de 5 V precedido por un convertidor de nivel `BSS138` (`D32` 3.3 V → 5 V), con diodo flyback `1N4007`
- **Transmisión:** correa GT2 (paso 2 mm) con polea de 20 dientes (40 mm/vuelta; 80 pasos/mm a 16 micropasos en los sketches de prueba; 160 pasos/mm a 32 micropasos en `rutina_borrado` y `control_wifi_app`)

## Alimentación

```
Fuente 24 V ──┬── VM de los TMC5160 (X e Y)
              ├── LM2596 → 12 V ── relé ── solenoide
              └── LM2596 → 5 V ─── ESP32 (VIN), finales de carrera, relé, convertidores de nivel (HV)
ESP32 3V3 ────── VIO de los drivers, convertidores de nivel (LV: U6 finales, U7 relé D32)
GND común a todo el sistema
```

> ⚠️ Ajusta el voltaje de salida de cada LM2596 con un multímetro **antes** de conectarle carga.

## Estructura del repositorio

```
Backup_ESP32/
  esp32_flash_4MB.bin           Respaldo completo de la flash (4 MB) del ESP32
CAD/                            Diseño mecánico Fusion 360 (.f3z) y 25 piezas 3D (.3mf/.STL)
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
  rutina_borrado/               Rutina de borrado zigzag con solenoide y finales (reconstruida del ESP32)
  control_wifi_app/             Firmware completo WiFi Dual (WebSocket + HTTP) para la app móvil
AppMovil/                       Aplicación móvil en React Native + Expo (Android/iOS)
Manuales/                       Manuales de Usuario, Técnico, Informe Ejecutivo, assets y compiladores PDF/DOCX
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

## Sketch de rutina de borrado

`Mov/rutina_borrado/rutina_borrado.ino` (reconstruido desde la flash del ESP32) ejecuta de forma autónoma al encender:
1. Configura el solenoide (`D32`, relé activo en `LOW`), los drivers TMC5160 por `SW_SPI` (32 micropasos, 400 mA) y los 4 finales de carrera (`D25`, `D26`, `D14`, `D13` con `INPUT_PULLUP`, activos en `LOW`).
2. Espera 10 s y realiza un vaivén de aviso de 5 mm con el solenoide arriba.
3. Baja el solenoide y barre un área de prueba de 200 × 100 mm en zigzag (pasadas cada 20 mm), vigilando los finales de carrera durante todo el movimiento.
4. Sube el solenoide, regresa a `(0, 0)` y corta la corriente de los motores.

## Firmware completo WiFi (`Mov/control_wifi_app`)

`Mov/control_wifi_app/control_wifi_app.ino` implementa el control inalámbrico en tiempo real del robot usando ambos núcleos del ESP32:
- **Núcleo 1 (tiempo real):** generación de pulsos `AccelStepper` (160 pasos/mm a 32 micropasos), verificación `SW_SPI` (`0x30`) de ambos `TMC5160T Pro`, control del solenoide (`D32`, activo en `LOW`), vigilancia de los 4 finales de carrera (`D25`, `D26`, `D14`, `D13`) y *watchdog* de seguridad (350 ms) para movimiento libre con joystick.
- **Núcleo 0 (red):** servidor HTTP REST (puerto `80`), servidor WebSocket RFC-6455 (puerto `81`) y mDNS (`robotpizarra.local`).
- **WiFi Dual Inteligente:** al arrancar intenta conectarse a la red configurada (por ejemplo, el Hotspot de tu teléfono) y mantiene activo el punto de acceso de respaldo `RobotPizarra-AP` (`192.168.4.1`, clave `12345678`).
- **Parámetros guardados en flash (`Preferences`):** credenciales WiFi, dimensiones (`1700 × 700 mm`), `pasos/mm`, velocidad, aceleración, corriente (`400 mA` por defecto), paso de borrado e inversión de ejes.

### Cómo cargarlo al ESP32
1. Abre `Mov/control_wifi_app/control_wifi_app.ino` en Arduino IDE (con `TMCStepper` y `AccelStepper` instaladas) o compila con `arduino-cli`.
2. Selecciona la placa **ESP32 Dev Module** y sube el sketch (si falla la carga por el pin de *strapping* `D2`, desconecta temporalmente `MOSI` durante el flasheo).

## Aplicación Móvil (`AppMovil`)

Aplicación desarrollada con **React Native + Expo + TypeScript** que cubre:
- **Control Libre (Joystick 360°):** movimiento continuo proporcional en X, Y y diagonales con ajuste de velocidad, bloqueo opcional de ejes, pasos precisos y control manual del solenoide borrador.
- **Mapa 2D (1.7 × 0.7 m) y Borrado:** visualización de posición en vivo, ir a un punto al tocar la pizarra, selección rectangular de zona a borrar, borrado completo en zigzag, *homing* automático y **PARO** de emergencia fijo.
- **Escáner de Pizarra y Google Drive:** captura con la cámara del teléfono (o galería), recorte por 4 esquinas con corrección de perspectiva, filtro *Pizarra Limpia* para eliminar sombras/reflejos conservando los colores de marcador, agrupación por clase/tema en **PDF multipágina** y botón directo para guardar/compartir en **Google Drive**.
- **Modo Simulador Virtual:** incluido en la pestaña *Ajustes* para probar toda la app sin necesidad de tener el robot conectado.

### Cómo ejecutarla en tu teléfono
1. Entra a la carpeta de la app e inicia el servidor de desarrollo:
   ```powershell
   cd AppMovil
   npx expo start
   ```
2. Instala **Expo Go** en tu teléfono (Android o iOS) y escanea el código QR.
3. **Uso recomendado en aula con Google Drive:** activa el *Hotspot* (Zona WiFi) de tu teléfono y guárdalo en la pestaña *Ajustes* mientras estés conectado a `RobotPizarra-AP` (`192.168.4.1`). Así controlarás el robot y mantendrás datos móviles activos para subir escaneos a Google Drive al instante.

## Estado

- [x] Esquema eléctrico de potencia y control
- [x] Sketch de prueba de movimiento
- [x] Control del solenoide y parada por finales de carrera en rutina zigzag de prueba (`rutina_borrado`)
- [x] Confirmar la polea real y calibrar los pasos/mm (polea GT2 de 20 dientes, 160 pasos/mm a 32 micropasos)
- [x] Homing con finales de carrera y recorrido del área completa (1.7 × 0.7 m) en firmware WiFi (`control_wifi_app`)
- [x] Comunicación WiFi (WebSocket + HTTP) y aplicación móvil con escáner y compartir a Google Drive (`AppMovil`)

## Licencia

Distribuido bajo la licencia MIT. Consulta [`LICENSE`](LICENSE).
