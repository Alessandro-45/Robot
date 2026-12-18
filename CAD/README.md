# Diseño Mecánico y Piezas 3D (`CAD/`)

Esta carpeta reúne los archivos de diseño mecánico asistido por computadora (CAD) y las piezas impresas en 3D del prototipo del Robot Borra-Pizarras.

## Ensamblaje principal (Autodesk Fusion 360)

- **`V_Slot_Belt_and_Pinion_PROTOTYPE.f3z`**: Ensamblaje completo de referencia en Autodesk Fusion 360 (perfilería V-Slot / T-Slot `5537T231`, ruedas con rodamientos `625-2Z`, tornillería M4/M5 y geometría de transmisión por correa).
  - **Diferencia respecto al prototipo físico actual:** En el ensamblaje `.f3z`, el actuador de referencia (`SG90`) aparece ubicado al **lado derecho** (visto desde arriba). En el robot físico definitivo, el servomotor `SG90` fue descartado y **no se utiliza**; en su lugar **se utiliza activamente un solenoide de `12 V DC`** para bajar y levantar el borrador, montado con el mismo principio geométrico en posición especular al **lado izquierdo** (visto desde arriba). Al tratarse de una sustitución mecánica directa sobre el mismo carro, no fue necesario remodelar el ensamblaje en Fusion 360.

## Piezas para impresión 3D (`piezas_3d/`)

Se incluyen **25 archivos** (`.3mf` y `.STL`) organizados por función mecánica (el archivo `.gcode` de corte para Ender-3 V3 KE se omitió del repositorio por tamaño):

| Categoría | Archivos incluidos |
|---|---|
| **Carros y desplazamiento eje Y** | `carrie y.3mf`, `Carrier 2.3mf`, `CARRIER Y 2.3mf`, `ECON PART CARRIER Y.3mf` |
| **Tensores y extremos X / Y** | `tensor derecho.3mf`, `tensor derecho v2.3mf`, `tensor y 1.3mf`, `tensor y 1 v2.3mf`, `lado derecho tensor.3mf`, `lado izquierdo tensor.3mf`, `lado izquierdo eje x.3mf`, `APRETADOR TECNICO.3mf` |
| **Carcasas, tapas y encajes** | `tapa V1.3mf`, `tapa v2.3mf`, `casing pared.3mf`, `empotrado v2.3mf`, `adaptador.3mf`, `modelo 1 encaje.3mf`, `modelo 2 encaje.3mf`, `modelo3.3mf`, `Outer_Fixed_Body.STL`, `Inner_Moving_Structure.STL`, `Adjuster_Wheel.STL` |
| **Soportes de actuador (referencia servo)** | `SERVO 1.3mf`, `SERVO 2.3mf` |
