# Inventario de prueba

Datos inventados para probar el sistema sin capturar nada a mano.

| Archivo | Dónde se importa | Contenido |
|---|---|---|
| `inventario-prestamos-prueba.xlsx` | **Inventario préstamos → Importar CSV / Excel** | 30 artículos (cables, switches, routers, herramientas, módulos) |
| `inventario-general-prueba.xlsx` | **Inventario general → Importar CSV / Excel** | 26 registros (racks, equipo fijo, computadoras, mobiliario, equipo dado de baja) |

Las columnas se asignan solas y las categorías son las que el sistema crea al instalarse.

`inventario-desordenado-ejemplo.xlsx` es un Excel "como los de la vida real" para probar el importador:
título arriba, columnas con otros nombres ("Equipo", "Piezas"), secciones como "CABLES DE CONSOLA",
cantidades como "10 pzas" o "N/A", una fila de TOTAL, encabezados repetidos y datos faltantes.

Para que se note qué probar:
- **Stock bajo**: "Cable cruzado Cat 6 de 2 m" y "Adaptador USB-C a Ethernet" ya están en su mínimo.
- **Ocultos al alumno**: "Router Cisco ISR 4321" y "Reflectómetro OTDR" no aparecen en el catálogo del portal.
- **Estados** del inventario general: hay registros en Bueno, Regular, Dañado y De baja.

Todo lo de prueba se reconoce fácil: los códigos empiezan con `PRB-`, los números de serie e
inventario también, y las observaciones dicen **DATO DE PRUEBA**. Para quitarlo después, busca `PRB-`
en cada inventario y dalo de baja, o restaura una copia de seguridad hecha antes de importar.

Para cambiar los datos, edita `generar.py` y ejecútalo (`python generar.py`, necesita `openpyxl`).
