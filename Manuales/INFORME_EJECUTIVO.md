---
titulo: Informe Ejecutivo de Proyecto
titulo_corto: Informe Ejecutivo — Robot Borra-Pizarras
subtitulo: Diseño, Construcción, Control Inalámbrico y Digitalización para Pizarras Acrílicas
tipo: INFORME EJECUTIVO DE PROYECTO
proyecto: Diseño de un Limpiador y Escáner Robótico de Pizarras (Acta/Contrato 239-2024)
programa: Gran Misión Ciencia, Tecnología e Innovación Dr. Humberto Fernández Morán
responsable: Prof. Yosly Caridad Hernández Bieliukas
audiencia: Dirección de proyecto, comité evaluador e institución contratante
version: 1.0 (Borrador para cierre)
fecha: Diciembre 2026
---

## 1. Resumen Ejecutivo

El presente informe resume los resultados técnicos, los entregables producidos y el estado actual del proyecto **Diseño de un Limpiador y Escáner Robótico de Pizarras** (**Acta/Contrato 239-2024**), desarrollado en el marco del programa **Gran Misión Ciencia, Tecnología e Innovación Dr. Humberto Fernández Morán**.

Se desarrolló un sistema integral compuesto por un **robot cartesiano de 2 ejes (`X`, `Y`) con actuador normal (`Z`)** para un área útil de **`1.70 m × 0.70 m`** sobre pizarra acrílica, su **electrónica de potencia y control (Esquemas KiCad Rev. 2, 0 errores ERC)**, un **firmware de tiempo real en ESP32 de doble núcleo** con conectividad WiFi dual, una **aplicación móvil multiplataforma (React Native / Expo)** para control remoto, borrado automático y escaneo de pizarras con exportación a PDF y Google Drive, y la documentación operativa y técnica completa.

> [!NOTE]
> **Contexto programático del proyecto:** El financiamiento institucional se formuló originalmente de manera conjunta integrando dos desarrollos independientes (*Diseño de un Limpiador y Escáner Robótico de Pizarras* y *Construcción de un Radiotelescopio Universitario*). Por criterio técnico y especialidad, la documentación, manuales y entregables se estructuraron por separado; el presente documento corresponde específicamente al subsistema del **Robot Limpiador y Escáner de Pizarras**.

> [!NOTE]
> Este documento se genera a partir de los artefactos verificados del repositorio (`CAD/`, `Esquema/`, `Mov/`, `AppMovil/`, `Backup_ESP32/` y `Manuales/`). Ya incluye la fotografía real de la electrónica (`fotos/foto_caja_electronica.jpg`) y el render de las piezas impresas en 3D (`assets/piezas_3d_cad.png`); restan únicamente 3 imágenes finales de campo/render y las métricas de prueba integral en aula.

![Vista general del robot instalado sobre la pizarra acrílica](fotos/foto_general_robot.jpg "wide")

---

## 2. Objetivos, Antecedentes y Alcance Ejecutado

### 2.1 Justificación en aula (Encuesta docente UCV, `n = 9`)

En la fase inicial de diagnóstico se aplicó una encuesta (Google Forms) a **`n = 9` profesores** pertenecientes a **7 escuelas de la Universidad Central de Venezuela** (Física [3], Bioanálisis [1], Computación [1], Educación [1], Escuela Dr. Jesús María Bianco [1], Farmacia [1] y Odontología [1]), cuyos resultados fundamentaron la automatización del proceso:

- **88.9 % (8/9)** indicó que el borrado manual interrumpe el desarrollo de la clase.
- **66.6 %** concentró la insatisfacción o postura neutral reportada en el corte semestral respecto al método tradicional de limpieza (en la distribución completa: `44.4 %` [4/9] insatisfechos/muy insatisfechos y `33.3 %` [3/9] neutrales).
- **33.3 % (3/9)** reportó carecer de borrador de pizarra en el aula.
- **100 % (9/9)** señaló que el borrado de tiza ensucia y dispersa polvo en el ambiente del aula.

Asimismo, la segunda característica más solicitada por los docentes en la encuesta inicial fue contar con un método para recolectar los residuos de tiza y preservar la calidad del aire en el aula. Este requerimiento quedó resuelto de raíz mediante una decisión de ingeniería: al estandarizar el sistema sobre **pizarras acrílicas de marcador borrable en seco**, se eliminó por completo la generación de polvo de tiza (protegiendo simultáneamente la salud en el aula y las guías, correas y electrónica del robot), haciendo innecesario un módulo adicional de aspiración o recolección de polvo.

### 2.2 Alcance funcional alcanzado (trazabilidad con los 8 objetivos específicos)

| N.º | Objetivo específico (componente Pizarra) | Estado | Implementación verificada |
|---|---|---|---|
| **1** | Analizar necesidades de limpieza de las pizarras | Completado | Encuesta en 7 escuelas de la UCV (`n = 9`) y definición de requerimientos CNC (`1700 × 700 mm`) |
| **2** | Diseñar el prototipo robótico CNC (ejes X-Y) | Completado | Estructura cartesiana V-Slot en Fusion 360 (`CAD/*.f3z`) y 25 piezas 3D en `CAD/piezas_3d/` |
| **3** | Desarrollar un sistema de control intuitivo | Completado | Firmware doble núcleo (`Mov/control_wifi_app/`) y app móvil Expo (`AppMovil/`: Joystick, Mapa 2D y ajustes) |
| **4** | Abordar el control de residuos / calidad del aire | Completado por rediseño | Migración justificada a pizarra acrílica libre de polvo de tiza (omisión de recolector de polvo) |
| **5** | Evaluar eficiencia y efectividad en entornos de aula | Validado en banco | Rutinas reproducibles en banco (`rutina_borrado` / `control_wifi_app`); métricas finales de aula `[Por medir]` |
| **6** | Refinar y ajustar el diseño para confiabilidad y durabilidad | Completado | Separadores PETG (`2 mm`), carcasa protectora impresa, cableado oculto y esquemas KiCad Rev. 2 |
| **7** | Adaptar sistema de recopilación de notas de pizarra | Completado | Sustitución técnica de `ESP32-CAM` por escáner móvil en `AppMovil` (corrección de perspectiva, filtro *Pizarra Limpia*, PDF y Google Drive) |
| **8** | Exhibir el proyecto en actividades académicas y *Semilleros Científicos* | Programado / coordinado | Demostraciones coordinadas con la Escuela de Física y Coordinación de Extensión para Semana de la Facultad |

### 2.3 Decisiones de diseño y refinamiento en campo

Durante la ejecución del proyecto se incorporaron tres decisiones clave de ingeniería orientadas a la durabilidad, la seguridad y el mantenimiento del equipo en aula:

1. **Estandarización en pizarras acrílicas:** Las evaluaciones técnicas mostraron que el polvo fino de tiza penetra en guías, poleas y electrónica, acelerando el desgaste del hardware. Se orientó el sistema a **pizarras acrílicas de marcador borrable en seco**, prescindiendo de subsistemas de aspiración de polvo.
2. **Gestión oculta de cableado y encapsulado:** Se canalizó internamente el cableado hacia motores y finales de carrera y se encapsuló la electrónica para protegerla frente a manipulación accidental y desgaste mecánico.
3. **Sincronización Hardware–Esquema–Firmware (Rev. 2):** Los planos eléctricos en KiCad 10 (`Esquema/`) reflejan con exactitud el pinout real cargado en el ESP32 (`D25`, `D26`, `D14`, `D13` para los 4 finales de carrera vía `U6` y `D32` vía el 2.º conversor `BSS138` `U7` hacia el módulo relé `K1`), garantizando trazabilidad total para mantenimiento.

---

## 3. Arquitectura de la Solución

El sistema opera bajo una arquitectura desacoplada en cuatro capas que comunican al usuario docente con el hardware electromecánico mediante red inalámbrica local:

![Arquitectura integral del sistema: potencia, ESP32 doble núcleo y aplicación móvil](assets/diagrama_arquitectura_sistema.svg "wide")

### 3.1 Subsistema Mecánico, CAD y Cinemática
- **Estructura y guiado:** Marco cartesiano basado en **perfilería V-Slot / T-Slot (`5537T231`)** y carros con ruedas de rodamientos **`625-2Z`**, complementado con **25 piezas diseñadas para fabricación aditiva (impresión 3D)** en `CAD/piezas_3d/` (carros Y, tensores de correa X/Y, carcasas protectoras, tapas y encajes) y el ensamblaje fuente de Fusion 360 (`CAD/V_Slot_Belt_and_Pinion_PROTOTYPE.f3z`). Durante el ajuste del eje vertical sobre el horizontal se compensaron desalineaciones de hasta **`2 mm`** mediante **cilindros separadores impresos en 3D en PETG**, validados con pruebas de deslizamiento y verificación geométrica.
- **Cinemática y transmisión:** 2 ejes independientes (`X`, `Y`) accionados por motores `2 × NEMA 17` (`1.8°`, `1.5 A`) con correa dentada **GT2** (paso `2 mm`) y polea confirmada de **20 dientes** (`40.0 mm/rev`), logrando `160 pasos/mm` a `32 micropasos` (`6.25 µm/paso`), velocidad nominal de `50 mm/s` y aceleración de `150 mm/s²`.
- **Actuador de borrado (`Z`) y correspondencia CAD–Prototipo:** El actuador **activo en operación** es un **solenoide de `12 V DC`** accionado mediante módulo relé de 1 canal (`K1`, precedido por el conversor de nivel `BSS138` `U7` conectado a `GPIO32`, activo en `LOW`) con diodo *flyback* `1N4007` en paralelo y `250 ms` de estabilización para bajar y levantar el borrador contra la pizarra. En el ensamblaje de referencia `.f3z`, el actuador inicial (`SG90`) aparecía ubicado al **lado derecho** visto desde arriba; en el prototipo físico definitivo, dicho servomotor fue **descartado y no se utiliza**, instalándose en su lugar el **solenoide de `12 V`** con exactamente el mismo principio de sujeción en posición especular (**lado izquierdo** visto desde arriba). Al tratarse de una sustitución mecánica simple y directa sobre el mismo carro, se conservaron los archivos `.f3z` y `.3mf`/`.STL` originales sin necesidad de remodelar el ensamblaje en Fusion 360.

![Piezas mecánicas impresas en 3D del repositorio CAD](assets/piezas_3d_cad.png "wide")

![Disposición del carro móvil y actuador: prototipo físico (solenoide izquierdo) vs. referencia CAD (servo derecho)](assets/diagrama_carro_solenoide.svg "wide")

![Render CAD del ensamblaje completo en Fusion 360](fotos/render_cad_estructura.png "wide")

### 3.2 Subsistema Electrónico (Esquemas Rev. 2)
- **Alimentación escalonada:** Fuente principal conmutada de `24 V DC` para potencia de drivers `TMC5160T Pro` (`VM`), con dos reguladores buck **`LM2596`** ajustados a `12 V` (solenoide) y `5 V` (ESP32 `VIN`, finales de carrera, módulo relé y lado `HV` de los conversores de nivel), más el regulador interno `3.3 V` del ESP32 para lógica (`VIO`, `LV`).
- **Adaptación y protección de señales (`2 × BSS138`):** El sistema incorpora **dos módulos conversores bidireccionales `BSS138` de 4 canales**: `U6` para adaptar las señales de los 4 finales de carrera (`5 V` → `3.3 V` hacia `D25/D26/D14/D13`), y **`U7` ubicado inmediatamente antes de la entrada `IN` del módulo relé `K1`** para adaptar la señal de disparo desde `D32` (`3.3 V` → `5 V`).
- **Verificación:** Esquema completo de 2 hojas en KiCad 10 validado con **0 errores ERC** (`Esquema/robot_borrador.pdf`), coincidente con el montaje físico real en la caja electrónica.

![Interior de la caja electrónica con ESP32, drivers TMC5160T Pro, 2x BSS138, LM2596 y módulo relé](fotos/foto_caja_electronica.jpg "wide")

### 3.3 Firmware ESP32 Doble Núcleo (`Mov/control_wifi_app`)
- **Núcleo 1 (Tiempo Real):** Generación de pulsos con `AccelStepper`, configuración y verificación `SW_SPI` (`version = 0x30`) de ambos `TMC5160T Pro` con modo silencioso *StealthChop*, vigilancia por triple lectura de los 4 finales de carrera (`INPUT_PULLUP`, activos en `LOW`) y *watchdog* de `350 ms` para el joystick.
- **Núcleo 0 (Conectividad):** Red WiFi Dual (`WIFI_AP_STA`) con punto de acceso propio (`RobotPizarra-AP` en `192.168.4.1`) y conexión simultánea a red externa (p. ej., *Hotspot* del teléfono), servidor HTTP REST (puerto `80`), WebSocket RFC-6455 (puerto `81`) y resolución mDNS (`robotpizarra.local`).

### 3.4 Aplicación Móvil y Escáner (`AppMovil`)
Desarrollada en **React Native + Expo + TypeScript**, integra en una sola interfaz:
- **Control Libre:** Joystick proporcional 360°, bloqueo por eje, pasos discretos y control manual del solenoide.
- **Mapa 2D y Borrado Automático:** Visualización de posición en vivo sobre `1.7 × 0.7 m`, desplazamiento por toque, borrado por zona rectangular o borrado completo en zigzag, *homing* automático y botón fijo de **PARO** de emergencia.
- **Escáner y Google Drive:** Digitalización desde cámara o galería, recorte por 4 esquinas con transformación homográfica, filtro *Pizarra Limpia* (eliminación de sombras conservando colores de marcador), exportación a **PDF multipágina** y carga directa a **Google Drive**.

---

## 4. Hitos Técnicos y Trazabilidad

Los hitos registrados en la bitácora técnica del repositorio (`Mov/NOTAS_PROYECTO.md` y control de versiones Git) documentan la evolución verificada del prototipo:

| Fecha | Hito alcanzado | Evidencia en repositorio |
|---|---|---|
| **Semestres 1–3 (2025)** | Encuesta docente en 7 escuelas de la UCV (`n = 9`), definición de transmisión por poleas y ajuste mecánico con separadores PETG (`2 mm`) | `Informe de resultado semestre 1-3.docx`, `Informe técnico 1. Pizarra.docx` |
| **Abril – Mayo 2026** | Modelado CAD 3D en Fusion 360 de la estructura V-Slot e impresión 3D de carros, tensores y carcasas protectoras | `CAD/V_Slot_Belt_and_Pinion_PROTOTYPE.f3z`, `CAD/piezas_3d/` |
| **2026-11-12** | Planos iniciales de potencia/control y primer sketch de prueba SPI + rutinas cuadrado/zigzag | `Esquema/`, `Mov/prueba_movimiento/` |
| **2026-11-24** | Definición de bus `VM = 24 V`, regulación dual `LM2596` (`12 V` y `5 V`), finales de carrera y relé | `Mov/NOTAS_PROYECTO.md` |
| **2026-11-29** | Primera prueba exitosa de movimiento en ambos ejes (`SW_SPI`, `version=0x30`, `400 mA`) y resolución de conflicto de *strapping* en `D12` | `Mov/prueba_autonoma/` |
| **2026-12-05 / 12-13** | Compilación de rutina de borrado con solenoide (`D32`), finales (`D25/D26/D14/D13`), 32 micropasos (`160 pasos/mm`) y respaldo completo de flash (4 MB) | `Mov/rutina_borrado/`, `Backup_ESP32/esp32_flash_4MB.bin` |
| **2026-12-15** | Integración de firmware WiFi Dual (`control_wifi_app`) y aplicación móvil Expo (`AppMovil`) | `Mov/control_wifi_app/`, `AppMovil/` |
| **2026-12-18** | Confirmación de polea GT2-20T, sincronización de esquema KiCad Rev. 2 y generación de Manuales de Usuario y Técnico | `Esquema/`, `Manuales/` |

---

## 5. Entregables del Proyecto

Todos los artefactos técnicos y documentales se encuentran versionados en el repositorio oficial del proyecto:

| Entregable | Ubicación en repositorio | Descripción |
|---|---|---|
| **Diseño mecánico y CAD** | `CAD/V_Slot_Belt_and_Pinion_PROTOTYPE.f3z`, `CAD/piezas_3d/` | Ensamblaje Fusion 360 y 25 piezas `.3mf`/`.STL` para impresión 3D |
| **Esquemas electrónicos (Rev. 2)** | `Esquema/robot_borrador.kicad_pro`, `robot_borrador.pdf` | Proyecto KiCad 10 de 2 hojas (diagrama de bloques y cableado) |
| **Firmware WiFi completo** | `Mov/control_wifi_app/control_wifi_app.ino` | Control doble núcleo, HTTP REST, WebSocket y NVS |
| **Rutina autónoma de borrado** | `Mov/rutina_borrado/rutina_borrado.ino` | Firmware autónomo zigzag reconstruido desde flash |
| **Respaldo binario ESP32** | `Backup_ESP32/esp32_flash_4MB.bin` | Imagen completa de 4 MB lista para restauración rápida |
| **Aplicación móvil** | `AppMovil/` | Código fuente React Native / Expo (Android e iOS) |
| **Manual de Usuario** | `Manuales/MANUAL_DE_USUARIO.md` / `.pdf` | Guía operativa para docentes y personal de aula |
| **Manual Técnico** | `Manuales/MANUAL_TECNICO.md` / `.pdf` | Documentación de ingeniería, pines, protocolos y mantenimiento |

---

## 6. Validación, Pendientes de Cierre y Métricas de Campo

### 6.1 Aspectos validados en ingeniería
- Verificación eléctrica de planos en KiCad 10 sin errores ERC.
- Comunicación `SW_SPI` (`0x30`) y movimiento controlado de ambos ejes con `TMC5160T Pro` en modo *StealthChop*.
- Lectura segura de los 4 finales de carrera mediante `BSS138` con filtrado por triple lectura y accionamiento del solenoide de `12 V` con protección *flyback*.
- Flujo completo de interfaz en la aplicación móvil (incluyendo modo simulador virtual para pruebas sin hardware).

### 6.2 Elementos por completar antes de la entrega final
- **Evidencia fotográfica y CAD:** Ya se encuentran incorporados la fotografía real de la electrónica (`fotos/foto_caja_electronica.jpg`) y el render de piezas impresas en 3D (`assets/piezas_3d_cad.png`); restan únicamente **3 imágenes** por agregar en `Manuales/fotos/` (`foto_general_robot.jpg`, `foto_carro_solenoide.jpg` y `render_cad_estructura.png`) y recompilar.
- **Métricas de prueba integral en aula *(completar tras pruebas finales)*:**
  - Tiempo total de borrado de área completa (`1.70 × 0.70 m`) a `50 mm/s` *(estimación teórica de recorrido con paso de `35 mm`: ~12 min; ~4 min a `150 mm/s`)*: `[Por medir en campo]`.
  - Calidad de borrado en una pasada vs. doble pasada: `[Por registrar]`.
  - Tiempo de digitalización y subida a Google Drive en aula real: `[Por registrar]`.
- **Datos administrativos de cierre *(verificar y completar según acta oficial)*:**
  - Número de acta/contrato y programa definitivo: `[Verificar: Acta/Contrato 239-2024 / Gran Misión Ciencia, Tecnología e Innovación]`
  - Monto total aprobado / erogado y período rendido: `[Por completar]`
  - Fecha de entrega formal / acta de recepción: `[Por completar]`
  - Responsable técnico y administrativo / equipo ejecutor: `Prof. Yosly Hernández (Responsable Técnico y Administrativo); Grupo de Robótica UCV: Daniela Nogales, César (Modelado CAD), Neptali Ramírez, entre otros [Verificar y completar listado oficial]`

![Detalle del carro móvil, actuador solenoide 12 V y almohadilla borrador](fotos/foto_carro_solenoide.jpg "wide")

---

## 7. Conclusiones y Recomendaciones

1. **Cumplimiento técnico:** El prototipo alcanza una arquitectura cerrada y coherente entre mecánica, electrónica (Rev. 2), firmware de doble núcleo y aplicación móvil, resolviendo tanto la automatización del borrado como la preservación digital del contenido de la pizarra.
2. **Operación recomendada en aula:** Utilizar el modo **Hotspot del teléfono + Google Drive** configurado en la app para mantener control local sobre el robot sin perder conectividad a Internet al respaldar las clases en PDF.
3. **Mantenimiento y continuidad:** Conservar la imagen binaria `Backup_ESP32/esp32_flash_4MB.bin` como respaldo de recuperación rápida ante reemplazo del microcontrolador, mantener la corriente RMS en `400 mA` salvo que se instalen capacitores `C1/C2` de `100 µF / 35 V` en `VM`, y respetar el plan de mantenimiento preventivo detallado en la Sección 7.4 del *Manual Técnico*.
