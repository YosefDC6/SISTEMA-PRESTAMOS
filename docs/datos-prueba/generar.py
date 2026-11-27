"""
Genera el inventario DE PRUEBA para el Sistema de Préstamos:

  inventario-general-prueba.xlsx  → Inventario general → "Importar CSV / Excel"

Todo nace en el inventario general. La columna "Unidades para préstamo" dice
cuántas piezas de cada registro quedan listas para prestar; al importar,
esas piezas aparecen solas en Inventario préstamos (sin duplicar nada).

Las columnas tienen los mismos nombres que el importador, así que se asignan
solas. Las categorías son las que el sistema crea al instalarse.

Todo lo de prueba es fácil de reconocer:
  · los códigos empiezan con PRB-
  · las observaciones dicen "DATO DE PRUEBA"
  · los números de serie e inventario son inventados (empiezan con PRB)

Uso:  python generar.py      (necesita openpyxl: pip install openpyxl)
"""
from pathlib import Path
from openpyxl import Workbook
from openpyxl.styles import Font, PatternFill, Alignment
from openpyxl.utils import get_column_letter

AQUI = Path(__file__).parent
NOTA = 'DATO DE PRUEBA'

# ── Material que se presta ──────────────────────────────────────────
# (código, nombre, categoría, cantidad, stock mínimo, modelo, descripción, ¿se presta?)
# El stock mínimo y la descripción se ponen después en Inventario préstamos.
PRESTAMOS = [
    ('PRB-001', 'Cable de consola RJ45 a DB9', 'Cables de Consola', 12, 3, 'Cisco 72-3383-01', 'Cable azul rollover para configurar equipos por consola', 'Sí'),
    ('PRB-002', 'Cable de consola USB a RJ45', 'Cables de Consola', 8, 2, 'FTDI FT232R', 'Para laptops sin puerto serial; requiere driver FTDI', 'Sí'),
    ('PRB-003', 'Cable de consola USB Mini-B', 'Cables de Consola', 4, 1, 'Cisco CAB-CONSOLE-USB', 'Para el puerto USB de consola de routers ISR', 'Sí'),
    ('PRB-004', 'Cable serial V.35 DTE', 'Cables Seriales', 6, 2, 'CAB-V35MT', 'Lado DTE para enlaces WAN seriales', 'Sí'),
    ('PRB-005', 'Cable serial V.35 DCE', 'Cables Seriales', 6, 2, 'CAB-V35FC', 'Lado DCE; define el clock rate del enlace', 'Sí'),
    ('PRB-006', 'Cable Smart Serial a Smart Serial', 'Cables Seriales', 4, 2, 'CAB-SS-2626X', 'Enlace serial back-to-back entre routers', 'Sí'),
    ('PRB-007', 'Patch cord Cat 6 de 1 m', 'Cables Directos', 40, 10, 'UTP Cat 6', 'Cable directo T568B', 'Sí'),
    ('PRB-008', 'Patch cord Cat 6 de 3 m', 'Cables Directos', 25, 6, 'UTP Cat 6', 'Cable directo T568B', 'Sí'),
    ('PRB-009', 'Patch cord Cat 5e de 2 m', 'Cables Directos', 20, 5, 'UTP Cat 5e', 'Cable directo T568B', 'Sí'),
    ('PRB-010', 'Cable cruzado Cat 5e de 1 m', 'Cables Cruzados', 10, 3, 'UTP Cat 5e', 'T568A en un extremo y T568B en el otro', 'Sí'),
    ('PRB-011', 'Cable cruzado Cat 6 de 2 m', 'Cables Cruzados', 3, 3, 'UTP Cat 6', 'Quedan pocos: aparece en "Stock bajo"', 'Sí'),
    ('PRB-012', 'Adaptador USB a Serial DB9', 'Adaptadores', 10, 3, 'Prolific PL2303', 'Para usar el cable de consola en laptops', 'Sí'),
    ('PRB-013', 'Adaptador USB a Ethernet Gigabit', 'Adaptadores', 6, 2, 'TP-Link UE300', 'Puerto de red extra para laptops', 'Sí'),
    ('PRB-014', 'Adaptador USB-C a Ethernet', 'Adaptadores', 2, 2, 'Ugreen 50737', 'Quedan pocos: aparece en "Stock bajo"', 'Sí'),
    ('PRB-015', 'Switch Cisco Catalyst 2960 de 24 puertos', 'Switches', 6, 2, 'WS-C2960-24TT-L', 'Para prácticas de VLAN y STP', 'Sí'),
    ('PRB-016', 'Switch TP-Link no administrable de 8 puertos', 'Switches', 5, 1, 'TL-SG108', 'Para armar redes pequeñas rápido', 'Sí'),
    ('PRB-017', 'Router Cisco 1941', 'Routers', 6, 2, 'CISCO1941/K9', 'Para prácticas de enrutamiento estático y OSPF', 'Sí'),
    ('PRB-018', 'Router Cisco 2901', 'Routers', 4, 1, 'CISCO2901/K9', 'Con 2 puertos Gigabit y ranuras EHWIC', 'Sí'),
    ('PRB-019', 'Router Cisco ISR 4321', 'Routers', 2, 1, 'ISR4321/K9', 'Equipo delicado: solo para prácticas avanzadas', 'No'),
    ('PRB-020', 'Ponchadora RJ45', 'Herramientas', 8, 2, 'Pro\'sKit CP-376TR', 'Para armar cables con conectores RJ45', 'Sí'),
    ('PRB-021', 'Probador de cables RJ45/RJ11', 'Herramientas', 5, 2, 'Fluke MicroMapper', 'Verifica continuidad y orden de hilos', 'Sí'),
    ('PRB-022', 'Pelacables UTP', 'Herramientas', 8, 2, 'Klein VDV110-061', '', 'Sí'),
    ('PRB-023', 'Juego de desarmadores de precisión', 'Herramientas', 4, 1, 'iFixit Moray', '', 'Sí'),
    ('PRB-024', 'Multímetro digital', 'Herramientas', 3, 1, 'Steren MUL-600', '', 'Sí'),
    ('PRB-025', 'Módulo HWIC-2T (2 puertos seriales)', 'Módulos y Tarjetas', 4, 1, 'HWIC-2T', 'Se instala en routers 1941/2901 apagados', 'Sí'),
    ('PRB-026', 'Módulo SFP 1000Base-SX (fibra multimodo)', 'Módulos y Tarjetas', 6, 2, 'GLC-SX-MMD', 'Transceptor de fibra para switches', 'Sí'),
    ('PRB-027', 'Jumper de fibra LC-LC multimodo 2 m', 'Otro', 6, 2, 'OM3 dúplex', 'Usar con los módulos SFP SX', 'Sí'),
    ('PRB-028', 'Access Point Ubiquiti', 'Otro', 3, 1, 'UniFi U6 Lite', 'Para prácticas de redes inalámbricas', 'Sí'),
    ('PRB-029', 'Fuente PoE 48 V', 'Otro', 3, 1, 'Ubiquiti POE-48-24W', 'Alimenta los access point por el cable de red', 'Sí'),
    ('PRB-030', 'Reflectómetro OTDR', 'Herramientas', 1, 1, 'EXFO MaxTester 715B', 'Equipo costoso: solo lo presta el personal, no aparece en el catálogo', 'No'),
]

# ── Inventario general ──────────────────────────────────────────────
# (código, nombre, categoría, marca, modelo, serie, no. inventario, cantidad,
#  ubicación, estado, responsable, fecha de adquisición)
GENERAL = [
    ('PRB-LAB-001', 'Rack de piso 42U', 'Otro', 'Panduit', 'R4P', '', 'PRB-INV-0001', 2, 'Fondo del laboratorio', 'Bueno', 'Jefe de laboratorio', '2019-03-12'),
    ('PRB-LAB-002', 'Patch panel 24 puertos Cat 6', 'Otro', 'Panduit', 'DP24688TGY', '', 'PRB-INV-0002', 4, 'Rack 1', 'Bueno', 'Jefe de laboratorio', '2019-03-12'),
    ('PRB-LAB-003', 'Switch Cisco Catalyst 2960 de 48 puertos (red del laboratorio)', 'Switches', 'Cisco', 'WS-C2960X-48TS-L', 'PRBFOC2101A1', 'PRB-INV-0003', 1, 'Rack 1', 'Bueno', 'Jefe de laboratorio', '2020-08-20'),
    ('PRB-LAB-004', 'Switch Cisco Catalyst 3650 capa 3', 'Switches', 'Cisco', 'WS-C3650-24TS-L', 'PRBFDO2203B7', 'PRB-INV-0004', 1, 'Rack 1', 'Bueno', 'Jefe de laboratorio', '2021-02-10'),
    ('PRB-LAB-005', 'Router Cisco ISR 4331 (salida a internet)', 'Routers', 'Cisco', 'ISR4331/K9', 'PRBFLM2304C2', 'PRB-INV-0005', 1, 'Rack 1', 'Bueno', 'Jefe de laboratorio', '2021-02-10'),
    ('PRB-LAB-006', 'Firewall', 'Otro', 'Fortinet', 'FortiGate 60F', 'PRBFGT60F0001', 'PRB-INV-0006', 1, 'Rack 1', 'Bueno', 'Jefe de laboratorio', '2022-06-01'),
    ('PRB-LAB-007', 'Servidor de prácticas', 'Otro', 'Dell', 'PowerEdge R440', 'PRBDELL7H2K9', 'PRB-INV-0007', 1, 'Rack 2', 'Regular', 'Jefe de laboratorio', '2018-11-05'),
    ('PRB-LAB-008', 'UPS para rack 3 kVA', 'Otro', 'APC', 'SMT3000RM2U', 'PRBAS1847220', 'PRB-INV-0008', 1, 'Rack 2', 'Regular', 'Jefe de laboratorio', '2018-11-05'),
    ('PRB-LAB-009', 'Router Cisco 1941 (equipos de práctica fijos)', 'Routers', 'Cisco', 'CISCO1941/K9', '', 'PRB-INV-0009', 8, 'Rack 2', 'Bueno', 'Jefe de laboratorio', '2017-09-14'),
    ('PRB-LAB-010', 'Switch Cisco 2960 de 24 puertos (equipos de práctica fijos)', 'Switches', 'Cisco', 'WS-C2960-24TT-L', '', 'PRB-INV-0010', 8, 'Rack 2', 'Bueno', 'Jefe de laboratorio', '2017-09-14'),
    ('PRB-LAB-011', 'Computadora de escritorio', 'Otro', 'Lenovo', 'ThinkCentre M70s', '', 'PRB-INV-0011', 30, 'Mesas 1 a 6', 'Bueno', 'Jefe de laboratorio', '2023-01-23'),
    ('PRB-LAB-012', 'Monitor 22 pulgadas', 'Otro', 'Lenovo', 'ThinkVision E22-28', '', 'PRB-INV-0012', 30, 'Mesas 1 a 6', 'Bueno', 'Jefe de laboratorio', '2023-01-23'),
    ('PRB-LAB-013', 'Computadora del profesor', 'Otro', 'HP', 'ProDesk 400 G7', 'PRBMXL1234XYZ', 'PRB-INV-0013', 1, 'Escritorio del profesor', 'Bueno', 'Jefe de laboratorio', '2021-08-02'),
    ('PRB-LAB-014', 'Proyector', 'Otro', 'Epson', 'PowerLite X49', 'PRBX4KD12345', 'PRB-INV-0014', 1, 'Techo del aula', 'Regular', 'Jefe de laboratorio', '2019-07-15'),
    ('PRB-LAB-015', 'Pantalla de proyección', 'Otro', 'Steren', 'PAN-100', '', 'PRB-INV-0015', 1, 'Frente del aula', 'Bueno', 'Jefe de laboratorio', '2019-07-15'),
    ('PRB-LAB-016', 'Impresora láser', 'Otro', 'Brother', 'HL-L2350DW', 'PRBU63882K1N', 'PRB-INV-0016', 1, 'Mostrador', 'Dañado', 'Jefe de laboratorio', '2020-02-28'),
    ('PRB-LAB-017', 'Aire acondicionado minisplit', 'Otro', 'Mirage', 'Magnum 18', '', 'PRB-INV-0017', 2, 'Muro norte', 'Regular', 'Mantenimiento', '2016-05-10'),
    ('PRB-LAB-018', 'Mesa de trabajo para 5 personas', 'Otro', '', '', '', 'PRB-INV-0018', 6, 'Aula', 'Bueno', 'Jefe de laboratorio', '2016-05-10'),
    ('PRB-LAB-019', 'Silla apilable', 'Otro', '', '', '', 'PRB-INV-0019', 32, 'Aula', 'Regular', 'Jefe de laboratorio', '2016-05-10'),
    ('PRB-LAB-020', 'Pizarrón blanco', 'Otro', '', '', '', 'PRB-INV-0020', 1, 'Frente del aula', 'Bueno', 'Jefe de laboratorio', '2016-05-10'),
    ('PRB-LAB-021', 'Gabinete metálico con llave', 'Otro', '', '', '', 'PRB-INV-0021', 2, 'Bodega', 'Bueno', 'Jefe de laboratorio', '2016-05-10'),
    ('PRB-LAB-022', 'Bobina de cable UTP Cat 6 (305 m)', 'Cables Directos', 'Belden', '2412', '', 'PRB-INV-0022', 3, 'Bodega', 'Bueno', 'Jefe de laboratorio', '2024-01-15'),
    ('PRB-LAB-023', 'Bolsa de conectores RJ45 (100 piezas)', 'Otro', 'Panduit', 'SP688-C', '', 'PRB-INV-0023', 5, 'Gabinete A', 'Bueno', 'Jefe de laboratorio', '2024-01-15'),
    ('PRB-LAB-024', 'Fusionadora de fibra óptica', 'Herramientas', 'Fujikura', '41S', 'PRBFJK41S0099', 'PRB-INV-0024', 1, 'Gabinete con llave', 'Bueno', 'Jefe de laboratorio', '2022-10-03'),
    ('PRB-LAB-025', 'Router Cisco 2811 (modelo viejo)', 'Routers', 'Cisco', 'CISCO2811', 'PRBFTX1111A0', 'PRB-INV-0025', 4, 'Bodega', 'De baja', 'Jefe de laboratorio', '2009-06-01'),
    ('PRB-LAB-026', 'Switch Cisco Catalyst 2950 (modelo viejo)', 'Switches', 'Cisco', 'WS-C2950-24', '', 'PRB-INV-0026', 6, 'Bodega', 'De baja', 'Jefe de laboratorio', '2008-02-11'),
]


def hoja(ws, encabezados, filas, anchos):
    ws.append(encabezados)
    for f in filas:
        ws.append(list(f))
    cab = PatternFill('solid', fgColor='7A2E2E')
    for c in ws[1]:
        c.font = Font(bold=True, color='FFFFFF')
        c.fill = cab
        c.alignment = Alignment(vertical='center')
    for i, w in enumerate(anchos, start=1):
        ws.column_dimensions[get_column_letter(i)].width = w
    ws.freeze_panes = 'A2'
    ws.auto_filter.ref = ws.dimensions


def main():
    filas = []
    for (c, n, cat, q, _m, mod, d, presta) in PRESTAMOS:
        filas.append((c, n, cat, '', mod, '', '', q, 'Gabinete de préstamos', 'Bueno', 'Jefe de laboratorio', '',
                      f'{NOTA}. {d}'.rstrip('. ') if d else NOTA, q if presta == 'Sí' else ''))
    filas += [(*g, NOTA, '') for g in GENERAL]

    wb = Workbook()
    ws = wb.active
    ws.title = 'Inventario general'
    hoja(ws,
         ['Código', 'Nombre', 'Categoría', 'Marca', 'Modelo', 'Número de serie', 'No. de inventario', 'Cantidad',
          'Ubicación', 'Estado', 'Responsable', 'Fecha de adquisición', 'Observaciones', 'Unidades para préstamo'],
         filas,
         [13, 52, 18, 12, 22, 17, 17, 10, 24, 10, 20, 20, 40, 22])
    wb.save(AQUI / 'inventario-general-prueba.xlsx')
    vieja = AQUI / 'inventario-prestamos-prueba.xlsx'
    if vieja.exists():
        vieja.unlink()
    prestan = sum(1 for f in filas if f[-1] != '')
    print(f'Listo: {len(filas)} registros en el inventario general; {prestan} con piezas para préstamo.')


if __name__ == '__main__':
    main()
