# Manuales del Robot Borra-Pizarras

Esta carpeta contiene las fuentes en Markdown, diagramas, vistas de interfaz, espacios para fotografías reales y el compilador local económico **Markdown → PDF**.

## Archivos principales

- `MANUAL_DE_USUARIO.md` → `MANUAL_DE_USUARIO.pdf` (guía para docentes y operadores de aula).
- `MANUAL_TECNICO.md` → `MANUAL_TECNICO.pdf` (ingeniería mecánica, esquemas KiCad Rev. 2, firmware, protocolo, app y mantenimiento).
- `compilar_manuales.py`: compila ambos archivos Markdown a PDF usando `mistune`, `pygments` y Microsoft Edge headless (sin dependencias en la nube).
- `generar_vistas_app.py`: regenera las capturas PNG de la aplicación móvil y los diagramas SVG técnicos en `assets/`.

## Cómo agregar el membrete institucional

1. Guarda la imagen del membrete como `assets/membrete.png` (también acepta `.jpg` o `.svg`).
2. Vuelve a ejecutar `python compilar_manuales.py`. El membrete aparecerá automáticamente en la cabecera de la portada y en el margen superior reservado (`30 mm`) de todas las páginas interiores.

## Cómo incorporar las fotografías reales del prototipo y el CAD

Los manuales ya tienen enlazadas las siguientes rutas en `fotos/` (mientras no existan, el compilador dibuja un recuadro limpio de espacio reservado):

- `fotos/foto_general_robot.jpg`: vista general del robot montado en la pizarra acrílica.
- `fotos/foto_carro_solenoide.jpg`: detalle del carro móvil, solenoide 12 V y almohadilla borrador.
- `fotos/foto_caja_electronica.jpg`: interior de la carcasa electrónica (ESP32, TMC5160T Pro, BSS138, LM2596 y relé).
- `fotos/render_cad_estructura.png`: render 3D o plano mecánico del marco, poleas GT2 y tensores.

Cuando tengas las imágenes, cópialas en `Robot/Manuales/fotos/` con esos nombres y ejecuta:

```powershell
python compilar_manuales.py
```
