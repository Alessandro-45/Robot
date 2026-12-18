---
titulo: Manual de Usuario y Operación
titulo_corto: Manual de Usuario — Robot Borra-Pizarras
subtitulo: Sistema Automático Limpiador y Escáner Robótico de Pizarras Acrílicas
tipo: MANUAL DE USUARIO Y OPERACIÓN
proyecto: Diseño de un Limpiador y Escáner Robótico de Pizarras (Acta/Contrato 239-2024)
programa: Gran Misión Ciencia, Tecnología e Innovación Dr. Humberto Fernández Morán
responsable: Prof. Yosly Caridad Hernández Bieliukas
audiencia: Docentes, estudiantes y operadores de aula
version: 1.0
fecha: Diciembre 2026
---

## 1. Propósito y Alcance del Equipo

El **Sistema Automático Limpiador y Escáner Robótico de Pizarras** es un equipo mecatrónico diseñado para el entorno académico universitario que combina dos funciones complementarias:

1. **Limpieza automatizada de pizarras acrílicas:** Un carro cartesiano motorizado recorre la superficie de la pizarra en un área útil de **1.70 m × 0.70 m** y acciona un borrador electromecánico para limpiar la pizarra completa o únicamente una zona rectangular seleccionada desde el teléfono.
2. **Digitalización de apuntes de clase y envío a Google Drive:** A través de la aplicación móvil dedicada, el docente o estudiante puede fotografiar la pizarra antes de borrarla, enderezar automáticamente la perspectiva, eliminar sombras y reflejos del acrílico, agrupar varias pizarras por asignatura en un único archivo **PDF multipágina** y compartirlo directamente en **Google Drive**.

> [!IMPORTANT]
> **Uso exclusivo en pizarras acrílicas (marcadores borrables en seco).**
> Este robot fue diseñado y refinado específicamente para operar sobre **pizarras acrílicas blancas**. **No debe instalarse ni utilizarse sobre pizarras de tiza**, ya que el polvo fino de tiza penetra en las guías, correas, poleas y circuitos electrónicos, acortando severamente la vida útil del equipo y comprometiendo su funcionamiento.

---

## 2. Identificación de Componentes y Área de Trabajo

El robot se monta sobre un marco cartesiano de dos ejes perpendiculares (**Eje X** horizontal de `1.70 m` y **Eje Y** vertical de `0.70 m`). El origen de coordenadas `(0, 0)` se ubica en la esquina **inferior izquierda** de la pizarra útil, coincidiendo con los sensores de límite mínimo (`X_MIN` y `Y_MIN`).

![Esquema cinemático cartesiano del robot sobre pizarra acrílica de 1.70 m x 0.70 m](assets/diagrama_cinematica_pizarra.svg "wide")

### Partes principales visibles para el operador

| Elemento | Ubicación habitual | Función para el usuario |
|---|---|---|
| **Marco y rieles cartesianos (X / Y)** | Perímetro de la pizarra acrílica | Guían el desplazamiento suave del puente vertical y del carro borrador. |
| **Carro móvil con solenoide y felpa** | Sobre la viga vertical móvil | Sube y baja el borrador contra la superficie acrílica de forma silenciosa y uniforme. |
| **Sensores de límite (4 finales de carrera)** | Extremos de los ejes X e Y | Detienen el carro automáticamente al llegar a los bordes y permiten encontrar el punto `(0, 0)`. |
| **Carcasa electrónica cerrada** | Lateral/superior del marco | Protege la fuente, el controlador WiFi ESP32 y los drivers; oculta el cableado para seguridad del operador. |
| **Interruptor / toma de alimentación principal** | Cable de entrada de la fuente `24 V` (`110/220 VAC`) | Energiza o corta por completo la alimentación eléctrica del sistema. |

![Vista general del robot montado en la pizarra acrílica del aula](fotos/foto_general_robot.jpg)

![Detalle del carro móvil, solenoide actuador y almohadilla borrador](fotos/foto_carro_solenoide.jpg)

---

## 3. Normas de Seguridad para el Operador

Antes de encender o mover el robot, respete siempre las siguientes medidas de seguridad:

> [!CAUTION]
> **Botón de Paro de Emergencia (`PARO`).**
> La aplicación móvil muestra de forma permanente un botón rojo **`PARO`** en la esquina superior derecha. Al pulsarlo, el robot **levanta de inmediato el borrador**, detiene el movimiento y corta la corriente de los motores. Ante cualquier ruido anómalo, obstrucción o movimiento inesperado, pulse **`PARO`** o desconecte la alimentación principal (`110/220 VAC`).

1. **Superficie despejada:** Antes de iniciar cualquier movimiento o rutina de borrado, verifique que no existan marcadores, borradores manuales, reglas, imanes, cables sueltos ni objetos en la bandeja inferior o dentro del área de `1.70 m × 0.70 m`.
2. **Mantenga las manos fuera de las correas y poleas:** Mientras el robot esté energizado o ejecutando una rutina (`MOVIENDO`, `HOMING`, `BORRANDO`), no introduzca dedos ni ropa cerca de las correas dentadas ni de la viga móvil.
3. **No mueva el carro a la fuerza con motores energizados:** Si necesita desplazar el carro manualmente por la pizarra, primero pulse **`Liberar Motores (OFF)`** en la pestaña *Control* o apague el equipo por completo. Mover el carro bruscamente a mano con el equipo encendido genera corrientes inducidas hacia los controladores.
4. **Uso exclusivo en interiores secos:** Evite derramar líquidos o rociar limpiadores directamente sobre la carcasa electrónica, los motores o los sensores de límite. Para limpiar la pizarra con líquido limpiavidrios/alcohol, hágalo con el equipo apagado y asegúrese de que la superficie esté seca antes de operar.
5. **Solo use marcadores borrables en seco:** Nunca intente borrar tinta permanente con el carro automatizado, ya que incrementaría la fricción de arrastre sobre las correas.

---

## 4. Puesta en Marcha Rápida en el Aula (5 Pasos)

Siga esta secuencia al iniciar una sesión de clases:

1. **Inspección rápida (10 s):** Compruebe que la superficie de la pizarra esté libre de objetos, la felpa del borrador esté limpia y las correas despejadas.
2. **Encendido eléctrico:** Conecte la alimentación principal del robot. El borrador permanecerá automáticamente en posición **ARRIBA (reposo)** y, tras unos segundos, el robot creará o se conectará a la red WiFi.
3. **Conexión desde el teléfono:** Abra la aplicación móvil **Robot Borra-Pizarras** (o ejecútela en *Expo Go*) y verifique en la barra superior que el indicador muestre el punto verde **`ESP32 WiFi`** (consulte la Sección 5 si es su primera conexión).
4. **Referenciado inicial (`Homing Automático`):** En la pestaña **Control** o **Pizarra**, pulse **`Homing Automático`** (o **`Ir a Origen (Homing 0,0)`**). El carro viajará suavemente hasta tocar los sensores de esquina inferior izquierda para calibrar su coordenada real `(0.0, 0.0)`.
5. **Flujo habitual de clase:** Escriba en la pizarra durante la clase → cuando se llene, vaya a la pestaña **Pizarra** y pulse **Borrar** (el sistema le sugerirá **Escanear primero** para guardar los apuntes en PDF/Google Drive antes de limpiar).

> [!TIP]
> **¿Por qué ejecutar `Homing Automático` al encender?**
> Al encender el equipo, el robot no sabe en qué punto quedó el carro tras el último uso. Ejecutar **Homing** al comenzar garantiza que el mapa 2D de la aplicación coincida exactamente con la posición física real y habilita los límites suaves de protección.

---

## 5. Conexión Inalámbrica y Modos de Red

El robot cuenta con un sistema **WiFi Dual Inteligente**: siempre mantiene activa su propia red de respaldo (**`RobotPizarra-AP`**) y, al mismo tiempo, puede conectarse al **Hotspot (Zona WiFi)** de su teléfono o al WiFi del aula.

| Modo de conexión | Cuándo usarlo | Dirección / Red | ¿Permite subir a Google Drive en vivo? |
|---|---|---|---|
| **Modo A: Hotspot del teléfono (Recomendado)** | En clases donde desea controlar el robot **y** subir el PDF a Google Drive al instante | Su propio Hotspot + `robotpizarra.local` (o IP asignada) | **Sí** (usa sus datos móviles sin cambiar de red) |
| **Modo B: Red directa del robot (`AP`)** | Primera configuración, o aulas sin cobertura de datos | Red: `RobotPizarra-AP` / Clave: `12345678` / IP: `192.168.4.1` | No mientras esté conectado al AP (el PDF queda guardado en el teléfono para subir luego) |
| **Modo C: Simulador Virtual** | Pruebas, demostraciones o práctica de uso sin robot físico | Activado en *Ajustes* (sin WiFi) | **Sí** (escáner y exportación PDF funcionan normal) |

### Cómo configurar el Modo Recomendado (Hotspot + Google Drive) por única vez

1. En su teléfono, conecte el WiFi a la red **`RobotPizarra-AP`** usando la contraseña **`12345678`**.
2. En la app, entre en la pestaña **Ajustes** y pulse **`AP: 192.168.4.1`** → **`Conectar a ESP32`** (asegúrese de desactivar el *Modo Simulador Virtual*).
3. En la tarjeta **Red WiFi para usar Google Drive en el Aula**, escriba el **nombre (SSID)** y la **contraseña** del *Hotspot* (Zona WiFi) de su teléfono y pulse **`Guardar Red WiFi en ESP32`**.
4. A partir de ese momento, cada vez que llegue al aula, **active primero el Hotspot de su teléfono** y luego encienda el robot: el robot se conectará automáticamente a su teléfono y podrá controlar el borrado y subir apuntes a Google Drive sin desconectar Internet.

> [!NOTE]
> Si el teléfono muestra el aviso *«Esta red WiFi no tiene acceso a Internet»* al conectarse a `RobotPizarra-AP`, seleccione **Mantener conexión**. El robot opera en red local y no necesita Internet para recibir comandos.

---

## 6. Guía Completa de la Aplicación Móvil

La interfaz de la aplicación consta de una **barra superior permanente**, un **área de trabajo** con cuatro pestañas y una **barra inferior de navegación**.

### 6.1 Barra Superior de Estado y Emergencia

En todo momento, independientemente de la pestaña en la que se encuentre, verá en la parte superior:

- **Indicador de conexión:** `ESP32 WiFi` (verde = conectado), `Conectando...` (ámbar), `Simulador` (azul) o `Sin conexión` (rojo). Tocándolo se abre la pestaña *Ajustes*.
- **Estado operativo del robot:** `LISTO`, `MOVIENDO`, `YENDO A PUNTO`, `HOMING %`, `BORRANDO %`, `EN PAUSA` o `ALARMA`.
- **Coordenadas en vivo:** Posición actual en centímetros y milímetros (`X` e `Y`) y estado del actuador (`ARRIBA` o `BORRADOR ABAJO`).
- **Botón rojo `PARO`:** Detención de emergencia inmediata.

---

### 6.2 Pestaña 1 — Control (Joystick 360° y Diagnóstico)

Esta pestaña está pensada para conducción manual directa, pruebas rápidas y referenciado del carro.

<div class="app-row">
<figure class="fig fig-app">
<img src="assets/app_01_control.png" alt="Pestaña Control: Joystick 360°, control de solenoide, pasos precisos y diagnóstico de sensores" />
<figcaption>Figura 6.1 — Pestaña Control (Joystick 360° y panel de diagnóstico).</figcaption>
</figure>
<figure class="fig fig-app">
<img src="assets/app_02_mapa.png" alt="Pestaña Pizarra: mapa interactivo 2D de 1.70 × 0.70 m con selección de zona y progreso zigzag" />
<figcaption>Figura 6.2 — Pestaña Pizarra (Mapa 2D y borrado zigzag en curso).</figcaption>
</figure>
</div>

1. **Movimiento Libre 360° (Joystick):**
   - Arrastre el círculo azul central en cualquier dirección (horizontal, vertical o diagonal). La velocidad es proporcional a cuánto aleje el dedo del centro. Al soltar, el robot frena suavemente y se detiene.
   - Use los botones **`Libre`**, **`Solo X`** o **`Solo Y`** para bloquear un eje cuando desee hacer trazos perfectamente rectos.
   - Seleccione la velocidad máxima deseada entre **`15`**, **`30`**, **`50`** (recomendada por defecto) o **`75 mm/s`**.
2. **Botón del Borrador (`BORRADOR ARRIBA / ABAJO`):**
   - Pulse este botón grande para bajar el solenoide contra la pizarra mientras conduce manualmente con el joystick (ideal para borrar una palabra o detalle puntual), y púlselo de nuevo para levantarlo.
3. **Desplazamiento Preciso:**
   - Permite mover el cabezal pasos exactos de **`±10 mm`** (`1 cm`) o **`±50 mm`** (`5 cm`) en X o en Y con un solo toque.
4. **Origen, Motores y Diagnóstico:**
   - **`Homing Automático`:** Lleva el carro a la esquina inferior izquierda usando los sensores físicos.
   - **`Fijar (0,0) Aquí`:** Define la posición actual como origen temporal sin hacer recorrido completo (útil solo si desea limitar una sub-área manual).
   - **`Liberar Motores (OFF)` / `Energizar Motores (ON)`:** Corta o activa la corriente de retención de los motores.
   - **`Test SPI Drivers`** e **indicadores inferiores:** Muestran en tiempo real si algún final de carrera (`D25`, `D26`, `D14`, `D13`) está activado (ámbar) y si ambos controladores (`TMC5160 X` y `TMC5160 Y`) responden correctamente (verde).

---

### 6.3 Pestaña 2 — Pizarra (Mapa 2D y Borrado Automático)

Representa a escala real la pizarra de **`1.70 m × 0.70 m`** (cuadrícula cada `10 cm`). El círculo indicador muestra la posición del borrador (azul cuando está arriba, ámbar cuando está abajo borrando).

1. **Seleccionar modo de toque:**
   - **`Dibujar Zona`:** Arrastre el dedo sobre el rectángulo blanco para encerrar únicamente la parte de la pizarra que desea borrar. Verá el área sombreada en azul, la trayectoria en **zigzag** (línea punteada morada) y las dimensiones en centímetros.
   - **`Ir a Punto`:** Toque cualquier lugar de la pizarra blanca y el cabezal viajará directo a esa coordenada (con el borrador levantado).
2. **Preajustes rápidos:** Toque **`Completa`**, **`Mitad Izq.`**, **`Mitad Der.`** o **`Centro`** para definir áreas estándar en un instante.
3. **Ejecutar el borrado:**
   - Pulse **`Borrar Zona Seleccionada`** o **`Borrado Completo (1.7 × 0.7 m)`**.
   - Si tiene activada la opción preventiva, aparecerá el diálogo **«¿Escanear antes de borrar?»** con tres opciones: **`Escanear primero`** (abre la cámara y deja la zona en espera), **`Borrar ahora`** o **`Cancelar`**.
4. **Control durante el borrado:**
   - Mientras borra, verá la barra de porcentaje y podrá pulsar **`Pausar`** (el robot levanta el borrador al instante para no manchar), **`Reanudar`** para continuar exactamente donde quedó, o **`Cancelar Borrado`** para abortar. Al finalizar, el carro levanta el borrador y regresa solo al origen `(0, 0)`.

---

### 6.4 Pestaña 3 — Escáner (Digitalización, Perspectiva y Google Drive)

Permite conservar los apuntes de clase con nitidez de documento escaneado antes de limpiar la pizarra.

<div class="app-row">
<figure class="fig fig-app">
<img src="assets/app_03_escaner.png" alt="Pestaña Escáner: banner de borrado en espera, clases activas y exportación PDF a Google Drive" />
<figcaption>Figura 6.3 — Pestaña Escáner y lista de pizarras por clase.</figcaption>
</figure>
<figure class="fig fig-app">
<img src="assets/app_04_recorte.png" alt="Modal de recorte por 4 esquinas con corrección de perspectiva y filtros Pizarra Limpia" />
<figcaption>Figura 6.4 — Ajuste de 4 esquinas y filtros de mejora.</figcaption>
</figure>
</div>

1. **Organizar por clase/materia:** Toque **`+ Nueva Clase`** para crear una carpeta de sesión con el nombre de la asignatura y el tema del día (por ejemplo, *Física II — Ecuaciones de Maxwell*). Todas las pizarras que capture se guardarán ordenadas dentro de esa sesión.
2. **Capturar la pizarra:**
   - Pulse **`Abrir Cámara`** (incluye botón de **`Linterna`** y un marco guía `17:7` para alinear la pizarra) o **`Desde Galería`** si tomó la foto previamente.
   - Si venía desde el aviso *«Escanear antes de borrar»*, verá un banner superior naranja que le permitirá iniciar el borrado apenas termine de guardar su foto.
3. **Recorte de perspectiva y filtros (Figura 6.4):**
   - **Paso 1 (Esquinas):** Arrastre los **4 círculos azules** exactamente sobre las 4 esquinas de la pizarra para corregir cualquier ángulo inclinado y pulse **`Procesar`**.
   - **Paso 2 (Filtro):**
     - **`Pizarra Limpia`** *(recomendado)*: Elimina el tono gris, sombras y reflejos del acrílico dejando el fondo blanco puro y conservando los colores originales de los marcadores (azul, rojo, verde, negro).
     - **`Blanco y Negro`**: Máximo contraste tipo fotocopia limpia para textos y ecuaciones con marcador oscuro.
     - **`Original`**: Conserva la fotografía enderezada sin alterar colores.
   - Pulse **`Guardar Pizarra en la Clase`**.
4. **Exportar PDF y subir a Google Drive:**
   - Cuando termine de capturar una o varias pizarras de la clase, pulse **`Exportar PDF y Compartir en Google Drive`**.
   - La app generará un único documento **PDF multipágina** con encabezado de materia/tema/fecha y abrirá el menú de compartir del teléfono: elija **Google Drive** (o **Guardar en Drive**) y seleccione la carpeta compartida con sus estudiantes.

---

### 6.5 Pestaña 4 — Ajustes (Conexión y Preferencias)

<figure class="fig fig-app">
<img src="assets/app_05_ajustes.png" alt="Pestaña Ajustes: Modo Simulador, conexión ESP32, configuración de Hotspot y parámetros" />
<figcaption>Figura 6.5 — Pestaña Ajustes (Conexión WiFi y calibración).</figcaption>
</figure>

Desde **Ajustes** el usuario habitual solo necesita utilizar tres secciones:
1. **Conexión con el Robot ESP32:** Permite alternar el **Modo Simulador Virtual** o conectar manualmente a `192.168.4.1` o `robotpizarra.local`.
2. **Red WiFi para usar Google Drive en el Aula:** Guarda el SSID y clave de su Hotspot o red WiFi en la memoria permanente del robot.
3. **Interruptor `Sugerir escaneo antes de borrar`:** Actívelo para evitar borrar apuntes importantes por descuido.

> [!WARNING]
> **No modifique los parámetros numéricos de calibración sin personal técnico.**
> Los campos `Pasos/mm (160)`, `Ancho X (1700)`, `Alto Y (700)` y `Corriente Drivers (400 mA)` corresponden a la configuración física validada del equipo. Alterar la corriente por encima de `400 mA` sin verificar los capacitores de protección puede provocar reinicios de los drivers.

---

## 7. Cuidado Básico y Solución de Problemas Frecuentes

### Mantenimiento sencillo por el usuario
- **Limpieza de la almohadilla borrador:** Retire o limpie la felpa al final de la semana sacudiendo el residuo seco de marcador; una felpa saturada de tinta seca deja rayas al borrar.
- **Limpieza ocasional del acrílico:** Cada cierto tiempo limpie la pizarra con un paño suave y alcohol o limpiador de pizarras acrílicas (con el robot apagado) para eliminar sombras residuales de marcador.

### Preguntas frecuentes y fallas comunes

| Síntoma observado | Causa probable | Qué debe hacer el operador |
|---|---|---|
| La barra superior muestra **`Sin conexión`** (rojo) | El teléfono no está en la red del robot o cambió la IP | Verifique si está conectado a `RobotPizarra-AP` (clave `12345678`) o a su Hotspot. En *Ajustes*, toque `AP: 192.168.4.1` o `robotpizarra.local` y pulse **Reconectar ESP32**. |
| El carro no inicia el borrado completo o dice estar fuera de zona | No se ha ejecutado el referenciado inicial | Pulse **`Homing Automático`** en *Control* (o **`Ir a Origen`** en *Pizarra*) para calibrar la posición `(0, 0)`. |
| El robot se detiene bruscamente con el mensaje **`Borrado detenido por final de carrera`** | El carro llegó físicamente al borde antes de terminar | Ejecute **`Homing Automático`**. Si el problema persiste en el mismo punto, notifique al personal técnico para revisar la tensión de correa o el tamaño configurado (`1700 × 700 mm`). |
| Al pulsar en el joystick el carro no responde o está muy lento | Motores bloqueados tras un `PARO` o velocidad baja seleccionada | Verifique que no haya un `PARO` activo, revise los selectores de velocidad (`50 mm/s`) y confirme que el indicador no esté en `BORRANDO` o `HOMING`. |
| La pizarra queda con rayas suaves después de borrar | Felpa sucia o pasada muy separada | Limpie o cambie la felpa del borrador. Si el marcador llevaba muchos días escrito, realice una segunda pasada. |
| Al exportar a Google Drive no aparece la subida inmediatamente | El teléfono está conectado directamente a `RobotPizarra-AP` sin datos | Use el **Modo Hotspot** (Sección 5), o desconéctese temporalmente de `RobotPizarra-AP` y vuelva a pulsar **Exportar PDF** usando sus datos móviles (las fotos ya están guardadas en la app). |
