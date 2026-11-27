# Inventario de prueba

Datos inventados para probar el sistema sin capturar nada a mano.

Todo nace en el **Inventario general**, así que solo hay un archivo:

| Archivo | Dónde se importa | Contenido |
|---|---|---|
| `inventario-general-prueba.xlsx` | **Inventario general → Importar CSV / Excel** | 56 registros: 30 de material de préstamo (cables, switches, routers, herramientas, módulos) y 26 de equipo fijo, mobiliario y equipo dado de baja |

La columna **"Unidades para préstamo"** dice cuántas piezas de cada registro se prestan. Al importar,
esas 28 cosas aparecen solas en **Inventario préstamos**, enlazadas a su registro del general (no se duplican).
Las columnas y las categorías se asignan solas.

`inventario-desordenado-ejemplo.xlsx` es un Excel "como los de la vida real" para probar el importador:
título arriba, columnas con otros nombres ("Equipo", "Piezas"), secciones como "CABLES DE CONSOLA",
cantidades como "10 pzas" o "N/A", una fila de TOTAL, encabezados repetidos y datos faltantes.

Para que se note qué probar:
- **No todo se presta**: "Router Cisco ISR 4321" y "Reflectómetro OTDR" quedan solo en el general; agrégalos
  después con **Inventario préstamos → Agregar desde inventario general**.
- **Stock mínimo y visibilidad** se ponen en Inventario préstamos (botón Editar de cada artículo).
- **Estados** del inventario general: hay registros en Bueno, Regular, Dañado y De baja.

Todo lo de prueba se reconoce fácil: los códigos empiezan con `PRB-`, los números de serie e
inventario también, y las observaciones dicen **DATO DE PRUEBA**. Para quitarlo después, busca `PRB-`
en cada inventario y dalo de baja, o restaura una copia de seguridad hecha antes de importar.

Para cambiar los datos, edita `generar.py` y ejecútalo (`python generar.py`, necesita `openpyxl`).
