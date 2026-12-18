# Documentación, Manuales e Informe del Robot Borra-Pizarras

Esta carpeta contiene las fuentes en Markdown, diagramas, vistas de interfaz, espacios para fotografías reales y los compiladores locales **Markdown → PDF** y **Markdown → DOCX (editable)**.

## Archivos principales

- `INFORME_EJECUTIVO.md` → `INFORME_EJECUTIVO.pdf` / `INFORME_EJECUTIVO.docx` (cierre técnico y ejecutivo del proyecto).
- `MANUAL_DE_USUARIO.md` → `MANUAL_DE_USUARIO.pdf` / `MANUAL_DE_USUARIO.docx` (guía para docentes y operadores de aula).
- `MANUAL_TECNICO.md` → `MANUAL_TECNICO.pdf` / `MANUAL_TECNICO.docx` (ingeniería mecánica/CAD, esquemas KiCad Rev. 2, firmware, protocolo, app y mantenimiento).
- `compilar_manuales.py`: compila los tres documentos Markdown a PDF usando `mistune`, `pygments` y Microsoft Edge/Chrome headless (Windows/macOS) o WebKit nativo en macOS.
- `exportar_docx.py`: exporta los tres documentos a `.docx` editables con `pandoc`, rasterizando automáticamente los diagramas `.svg` a `.png`.
- `generar_vistas_app.py`: regenera las capturas PNG de la aplicación móvil y los diagramas SVG técnicos en `assets/`.

## Cómo incorporar las fotografías reales del prototipo y el CAD

Los documentos ya tienen enlazadas las siguientes rutas en `fotos/` (mientras no existan, el compilador PDF dibuja un recuadro limpio de espacio reservado):

- `fotos/foto_caja_electronica.jpg` **(ya incorporada)**: interior de la carcasa electrónica (ESP32, TMC5160T Pro, 2× BSS138, LM2596 y relé).
- `fotos/foto_general_robot.jpg` *(pendiente)*: vista general del robot montado en la pizarra acrílica.
- `fotos/foto_carro_solenoide.jpg` *(pendiente)*: detalle del carro móvil, solenoide 12 V y almohadilla borrador.
- `fotos/render_cad_estructura.png` *(pendiente)*: render 3D del ensamblaje completo desde Fusion 360.

Cuando tengas las imágenes restantes, cópialas en `Manuales/fotos/` con esos nombres y ejecuta:

```bash
python3 compilar_manuales.py
python3 exportar_docx.py
```
