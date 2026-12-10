# Inventario de prueba

Datos inventados para probar el sistema sin capturar nada a mano.

| Archivo | Dónde se importa | Contenido |
|---|---|---|
| `inventario-prueba.xlsx` | **Inventario → Importar Excel** | 56 artículos: material que se presta (cables, switches, routers, herramientas, módulos) y equipo fijo, mobiliario y equipo dado de baja |

La columna **"Se presta"** (Sí / No) dice qué pueden pedir los alumnos. Las columnas y las categorías se
asignan solas.

`inventario-desordenado-ejemplo.xlsx` es un Excel "como los de la vida real" para probar el importador:
título arriba, columnas con otros nombres ("Equipo", "Piezas"), secciones como "CABLES DE CONSOLA",
cantidades como "10 pzas" o "N/A", una fila de TOTAL, encabezados repetidos y datos faltantes. No trae
columna "Se presta": el importador te pregunta si todo se presta, nada, o lo eliges fila por fila.

Para que se note qué probar:
- **No todo se presta**: "Router Cisco ISR 4321" y "Reflectómetro OTDR" entran como «No se presta»;
  actívalos después con el interruptor de la lista.
- **Stock mínimo y "solo ventanilla"** se ponen con el botón Editar de cada artículo.
- **Estado físico**: hay artículos en Bueno, Regular, Dañado y De baja.

Todo lo de prueba se reconoce fácil: los códigos empiezan con `PRB-`, los números de serie e
inventario también, y las observaciones dicen **DATO DE PRUEBA**. Para quitarlo después, busca `PRB-`
en el inventario y dalo de baja, o restaura una copia de seguridad hecha antes de importar.

Para cambiar los datos, edita `generar.py` y ejecútalo (`python generar.py`, necesita `openpyxl`).
