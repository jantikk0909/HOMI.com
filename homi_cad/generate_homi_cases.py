"""
Параметрический генератор 3D-корпусов НАСТОЯЩЕГО робота HOMI (рост 1000 мм)
по официальной 3D-геометрии из 8585/robot.js и assets/hommi-avatar.png,
нарезанный под 3D-принтер Flashforge Adventurer 5M (220 x 220 x 220 мм).

Генерирует:
1. Внутренние корпуса для датчиков (радар 60 ГГц в лобную часть головы,
   датчики среды дым/газ/температура в грудь, LiDAR/ИК-датчики в базу,
   отсек основной электроники).
2. Внешний корпус HOMI 1:1 по форме из robot.js:
   - База-платформа (с передним блоком 3 датчиков)
   - Конусно-бочкообразное тело (tapered-shell) с нагрудным блоком, кнопкой SOS и руками-плавниками
   - Характерная скруглённая голова (superSphere 0.55) с рамкой визора, экраном,
     верхним козырьком радара и круглыми ушами-модулями.
3. Автоматическую нарезку крупных узлов на детали <= 208 x 208 x 208 мм
   для стола Flashforge Adventurer 5M.
"""

import os
import math
import numpy as np
import trimesh
from shapely.geometry import Polygon, Point, box as sbox


# ============================================================================
# БАЗОВЫЕ ПАРАМЕТРЫ
# ============================================================================
# В robot.js высота модели ~6.95 ед. (база от 0, макушка головы ~6.90).
# Масштабируем так, чтобы полный рост робота составил ровно 1000 мм.
SCALE = 1000.0 / 6.90  # ~144.93 мм на 1 единицу robot.js

PRINTER_MAX_MM = 208.0  # Безопасный лимит для стола 220x220x220 мм
CUT_GAP = 0.25          # Технологический зазор между половинками при резке (мм)
SHELL_WALL = 3.2        # Толщина стенки внешнего корпуса (мм)
INNER_WALL = 2.0        # Толщина стенки внутренних боксов датчиков (мм)
PROFILE_2020 = 20.6     # Шахта под алюминиевый профиль 2020 (мм)


def ensure_dirs(base_dir: str):
    for sub in ["", "stl", "stl/inner_sensors", "stl/outer_shell"]:
        os.makedirs(os.path.join(base_dir, sub), exist_ok=True)


# ============================================================================
# ГЕОМЕТРИЧЕСКИЕ ПРИМИТИВЫ (ВОДОНЕПРОНИЦАЕМЫЕ)
# ============================================================================

def make_supersphere(power: float, rx: float, ry: float, rz: float,
                     n_lat: int = 36, n_lon: int = 56) -> trimesh.Trimesh:
    """
    Строит замкнутый суперэллипсоид (как superSphere в robot.js: sign(x)*|x|^power)
    с полуосями (rx, ry, rz) в системе координат: +Z вверх, +Y лицо, X ширина.
    """
    u = np.linspace(0.0, np.pi, n_lat)
    v = np.linspace(0.0, 2.0 * np.pi, n_lon, endpoint=False)

    verts = []
    # Южный полюс
    verts.append([0.0, 0.0, -rz])
    for i in range(1, n_lat - 1):
        su = math.sin(u[i])
        cu = math.cos(u[i])
        for j in range(n_lon):
            cv = math.cos(v[j])
            sv = math.sin(v[j])
            x0 = su * cv
            y0 = su * sv
            z0 = cu
            x = rx * math.copysign(abs(x0) ** power, x0)
            y = ry * math.copysign(abs(y0) ** power, y0)
            z = rz * math.copysign(abs(z0) ** power, z0)
            verts.append([x, y, z])
    # Северный полюс
    verts.append([0.0, 0.0, rz])

    verts = np.array(verts, dtype=np.float64)
    faces = []
    # Южная шапка
    for j in range(n_lon):
        jn = (j + 1) % n_lon
        faces.append([0, 1 + jn, 1 + j])
    # Средние кольца
    for i in range(n_lat - 3):
        r0 = 1 + i * n_lon
        r1 = 1 + (i + 1) * n_lon
        for j in range(n_lon):
            jn = (j + 1) % n_lon
            faces.append([r0 + j, r0 + jn, r1 + jn])
            faces.append([r0 + j, r1 + jn, r1 + j])
    # Северная шапка
    top_idx = len(verts) - 1
    r_last = 1 + (n_lat - 3) * n_lon
    for j in range(n_lon):
        jn = (j + 1) % n_lon
        faces.append([r_last + j, r_last + jn, top_idx])

    m = trimesh.Trimesh(vertices=verts, faces=np.array(faces), process=True)
    m.fix_normals()
    return m


def make_lathe_solid(profile_rz: list, n_seg: int = 64) -> trimesh.Trimesh:
    """
    Строит замкнутое тело вращения вокруг оси Z по профилю [(r0, z0), (r1, z1), ...].
    Первая и последняя точки автоматически замыкаются к r=0.
    """
    pts = list(profile_rz)
    if pts[0][0] > 1e-4:
        pts.insert(0, (0.0, pts[0][1]))
    if pts[-1][0] > 1e-4:
        pts.append((0.0, pts[-1][1]))

    angles = np.linspace(0.0, 2.0 * np.pi, n_seg, endpoint=False)
    verts = [[0.0, 0.0, pts[0][1]]]
    ring_indices = []

    for r, z in pts[1:-1]:
        ring = []
        for a in angles:
            ring.append(len(verts))
            verts.append([r * math.cos(a), r * math.sin(a), z])
        ring_indices.append(ring)

    top_idx = len(verts)
    verts.append([0.0, 0.0, pts[-1][1]])

    faces = []
    # Дно
    first_ring = ring_indices[0]
    for j in range(n_seg):
        jn = (j + 1) % n_seg
        faces.append([0, first_ring[jn], first_ring[j]])
    # Кольца
    for k in range(len(ring_indices) - 1):
        r0 = ring_indices[k]
        r1 = ring_indices[k + 1]
        for j in range(n_seg):
            jn = (j + 1) % n_seg
            faces.append([r0[j], r0[jn], r1[jn]])
            faces.append([r0[j], r1[jn], r1[j]])
    # Верх
    last_ring = ring_indices[-1]
    for j in range(n_seg):
        jn = (j + 1) % n_seg
        faces.append([last_ring[j], last_ring[jn], top_idx])

    m = trimesh.Trimesh(vertices=np.array(verts, dtype=np.float64), faces=np.array(faces), process=True)
    m.fix_normals()
    return m


def extrude_poly(poly: Polygon, height: float, z0: float = 0.0) -> trimesh.Trimesh:
    m = trimesh.creation.extrude_polygon(poly, height=height)
    if z0 != 0.0:
        m.apply_translation([0, 0, z0])
    return m


def make_rounded_rect_poly(w: float, h: float, r: float, cx: float = 0.0, cy: float = 0.0) -> Polygon:
    r = min(r, w / 2.0 - 0.1, h / 2.0 - 0.1)
    b = sbox(cx - w / 2.0 + r, cy - h / 2.0 + r, cx + w / 2.0 - r, cy + h / 2.0 - r)
    return b.buffer(r, resolution=16)


def make_box(sx: float, sy: float, sz: float, center=(0, 0, 0)) -> trimesh.Trimesh:
    m = trimesh.creation.box(extents=[sx, sy, sz])
    m.apply_translation(center)
    return m


def make_cyl(r: float, h: float, center=(0, 0, 0), axis='z', sections=36) -> trimesh.Trimesh:
    m = trimesh.creation.cylinder(radius=r, height=h, sections=sections)
    if axis == 'x':
        m.apply_transform(trimesh.transformations.rotation_matrix(np.pi / 2, [0, 1, 0]))
    elif axis == 'y':
        m.apply_transform(trimesh.transformations.rotation_matrix(np.pi / 2, [1, 0, 0]))
    m.apply_translation(center)
    return m


def make_sphere(rx: float, ry: float, rz: float, center=(0, 0, 0)) -> trimesh.Trimesh:
    m = trimesh.creation.icosphere(subdivisions=3, radius=1.0)
    m.apply_scale([rx, ry, rz])
    m.apply_translation(center)
    return m


def bool_union(meshes: list) -> trimesh.Trimesh:
    if len(meshes) == 1:
        return meshes[0]
    return trimesh.boolean.union(meshes, engine="manifold")


def bool_diff(a: trimesh.Trimesh, b_list) -> trimesh.Trimesh:
    if not isinstance(b_list, list):
        b_list = [b_list]
    if not b_list:
        return a
    u = bool_union(b_list) if len(b_list) > 1 else b_list[0]
    return trimesh.boolean.difference([a, u], engine="manifold")


def bool_inter(a: trimesh.Trimesh, b: trimesh.Trimesh) -> trimesh.Trimesh:
    return trimesh.boolean.intersection([a, b], engine="manifold")


def split_to_printer_bed(mesh: trimesh.Trimesh, prefix: str, max_dim: float = PRINTER_MAX_MM) -> list:
    """
    Рекурсивно разрезает любой слишком большой меш пополам вдоль самой длинной оси,
    пока каждая деталь не будет гарантированно <= max_dim (208 мм) для стола 220x220x220.
    Возвращает список кортежей (suffix, sub_mesh).
    """
    ext = mesh.extents
    if all(e <= max_dim for e in ext):
        return [(prefix, mesh)]

    # Выбираем ось с максимальным размером
    axis = int(np.argmax(ext))
    bmin, bmax = mesh.bounds[0][axis], mesh.bounds[1][axis]
    mid = 0.5 * (bmin + bmax)
    axis_names = [("L", "R"), ("B", "F"), ("Bot", "Top")]
    n0, n1 = axis_names[axis]

    # Строим огромные полупространства с технологическим зазором CUT_GAP
    big = 2000.0
    c_min = list(mesh.centroid)
    c_max = list(mesh.centroid)

    ext0 = [big, big, big]
    ext1 = [big, big, big]
    c0 = [0.0, 0.0, 0.0]
    c1 = [0.0, 0.0, 0.0]
    c0[axis] = (mid - CUT_GAP / 2.0) - big / 2.0
    c1[axis] = (mid + CUT_GAP / 2.0) + big / 2.0

    box0 = make_box(*ext0, center=c0)
    box1 = make_box(*ext1, center=c1)

    m0 = bool_inter(mesh, box0)
    m1 = bool_inter(mesh, box1)

    res = []
    if not m0.is_empty and len(m0.faces) > 0:
        res.extend(split_to_printer_bed(m0, f"{prefix}_{n0}", max_dim))
    if not m1.is_empty and len(m1.faces) > 0:
        res.extend(split_to_printer_bed(m1, f"{prefix}_{n1}", max_dim))
    return res


def save_stl(mesh: trimesh.Trimesh, path: str, check_printer: bool = True):
    mesh.process(validate=True)
    if check_printer and not mesh.is_watertight:
        trimesh.repair.fill_holes(mesh)
        mesh.process(validate=True)
    ext = mesh.extents
    wt = mesh.is_watertight
    vol_cm3 = abs(mesh.volume) / 1000.0
    fit_ok = all(e <= PRINTER_MAX_MM + 0.5 for e in ext)
    status = "OK" if (wt and (fit_ok or not check_printer)) else "WARN"
    print(
        f"[{status}] {os.path.relpath(path):56s} | "
        f"{ext[0]:5.1f} x {ext[1]:5.1f} x {ext[2]:5.1f} мм | "
        f"WT: {str(wt):5s} | {vol_cm3:6.1f} см3"
    )
    if check_printer and not fit_ok:
        raise ValueError(f"Деталь {path} не влезает в стол {PRINTER_MAX_MM} мм: {ext}")
    mesh.export(path)


# ============================================================================
# 1. ВНУТРЕННИЕ КОРПУСА ДЛЯ ДАТЧИКОВ (под геометрию HOMI)
# ============================================================================

def build_inner_radar_60ghz():
    """
    Внутренний бокс для mmWave-радара 60 ГГц (ставится в верхнюю лобную часть головы
    сразу за 3-глазковым козырьком).
    Передняя стенка 1.4 мм — радиопрозрачная для 60 ГГц.
    """
    iw, id_, ih = 66.0, 62.0, 26.0
    front_wall = 1.4
    ow = iw + 2 * INNER_WALL
    od = id_ + INNER_WALL + front_wall

    outer_p = make_rounded_rect_poly(ow, od, 4.0)
    inner_p = make_rounded_rect_poly(iw, id_, 2.5, cy=(INNER_WALL - front_wall) / 2.0)

    bottom = extrude_poly(outer_p, INNER_WALL, 0.0)
    walls = extrude_poly(outer_p.difference(inner_p), ih, INNER_WALL)

    posts, holes = [], []
    for sx in (-25.0, 25.0):
        for sy in (-23.0, 23.0):
            posts.append(make_cyl(3.0, 6.0, center=(sx, sy, INNER_WALL + 3.0)))
            holes.append(make_cyl(1.3, 8.0, center=(sx, sy, INNER_WALL + 3.0)))

    ears = []
    for sx in (-ow / 2.0 - 7.0, ow / 2.0 + 7.0):
        ears.append(extrude_poly(make_rounded_rect_poly(16.0, 20.0, 3.0, cx=sx), 4.0, 0.0))
        holes.append(make_cyl(1.7, 10.0, center=(sx, 0.0, 2.0)))

    holes.append(make_box(16.0, 10.0, 10.0, center=(0, -od / 2.0, INNER_WALL + 8.0)))
    for z_slot in (11.0, 18.0):
        holes.append(make_box(ow + 6.0, 24.0, 2.5, center=(0, 0, z_slot)))

    box_mesh = bool_diff(bool_union([bottom, walls] + posts + ears), holes)

    lid_plate = extrude_poly(outer_p, INNER_WALL, 0.0)
    lip = extrude_poly(
        make_rounded_rect_poly(iw - 0.5, id_ - 0.5, 2.0, cy=(INNER_WALL - front_wall) / 2.0).difference(
            make_rounded_rect_poly(iw - 4.0, id_ - 4.0, 1.5, cy=(INNER_WALL - front_wall) / 2.0)
        ),
        3.0, INNER_WALL,
    )
    lid_holes = [make_box(4.0, 32.0, 8.0, center=(x, 0, 1.0)) for x in (-15.0, 0.0, 15.0)]
    lid_mesh = bool_diff(bool_union([lid_plate, lip]), lid_holes)
    return box_mesh, lid_mesh


def build_inner_env_sensors():
    """
    Внутренний бокс датчиков среды (дым, газ, температура) — ставится за нагрудным
    модулем в верхней части туловища. Сквозные жабры для конвекции.
    """
    iw, id_, ih = 84.0, 54.0, 32.0
    ow, od = iw + 2 * INNER_WALL, id_ + 2 * INNER_WALL
    outer_p = make_rounded_rect_poly(ow, od, 4.0)
    inner_p = make_rounded_rect_poly(iw, id_, 2.0)

    bottom = extrude_poly(outer_p, INNER_WALL, 0.0)
    walls = extrude_poly(outer_p.difference(inner_p), ih, INNER_WALL)
    divider = make_box(2.0, id_ - 4.0, 10.0, center=(0, 0, INNER_WALL + 5.0))

    posts, holes, ears = [], [], []
    for cx in (-22.0, 22.0):
        for sx in (-12.0, 12.0):
            for sy in (-16.0, 16.0):
                posts.append(make_cyl(2.8, 5.0, center=(cx + sx, sy, INNER_WALL + 2.5)))
                holes.append(make_cyl(1.25, 7.0, center=(cx + sx, sy, INNER_WALL + 2.5)))

    for sx in (-ow / 2.0 - 7.0, ow / 2.0 + 7.0):
        ears.append(extrude_poly(make_rounded_rect_poly(16.0, 22.0, 3.0, cx=sx), 4.0, 0.0))
        holes.append(make_cyl(1.7, 10.0, center=(sx, 0, 2.0)))

    for x in np.linspace(-30.0, 30.0, 7):
        holes.append(make_box(4.0, od + 6.0, 18.0, center=(x, 0, INNER_WALL + 16.0)))
    holes.append(make_box(18.0, 10.0, 10.0, center=(0, -od / 2.0, INNER_WALL + 6.0)))

    box_mesh = bool_diff(bool_union([bottom, walls, divider] + posts + ears), holes)

    lid_plate = extrude_poly(outer_p, INNER_WALL, 0.0)
    lip = extrude_poly(
        make_rounded_rect_poly(iw - 0.5, id_ - 0.5, 2.0).difference(
            make_rounded_rect_poly(iw - 4.0, id_ - 4.0, 1.5)
        ),
        3.0, INNER_WALL,
    )
    lid_holes = [make_box(3.5, 34.0, 8.0, center=(x, 0, 1.0)) for x in np.linspace(-28.0, 28.0, 8)]
    lid_mesh = bool_diff(bool_union([lid_plate, lip]), lid_holes)
    return box_mesh, lid_mesh


def build_inner_front_ir_array():
    """
    Внутренний держатель для 3-х передних датчиков препятствий базы
    (повторяет тройной блок front-sensor-array из robot.js).
    """
    iw, id_, ih = 150.0, 34.0, 30.0
    ow, od = iw + 2 * INNER_WALL, id_ + 2 * INNER_WALL
    outer_p = make_rounded_rect_poly(ow, od, 6.0)
    inner_p = make_rounded_rect_poly(iw, id_, 3.0)

    bottom = extrude_poly(outer_p, INNER_WALL, 0.0)
    walls = extrude_poly(outer_p.difference(inner_p), ih, INNER_WALL)

    holes = []
    # 3 окна под датчики с шагом ~48 мм (как в robot.js: -0.33, 0, +0.33 * SCALE)
    for sx in (-48.0, 0.0, 48.0):
        holes.append(make_cyl(9.0, 14.0, center=(sx, od / 2.0 - 1.0, INNER_WALL + 14.0), axis='y'))
    holes.append(make_box(24.0, 12.0, 10.0, center=(0, -od / 2.0, INNER_WALL + 7.0)))
    return bool_diff(bool_union([bottom, walls]), holes)


def build_inner_electronics_bay():
    """
    Внутренний бокс основной электроники (SBC + питание), крепится на профиль 2020 внутри тела.
    """
    iw, id_, ih = 136.0, 96.0, 44.0
    ow, od = iw + 2 * INNER_WALL, id_ + 2 * INNER_WALL
    outer_p = make_rounded_rect_poly(ow, od, 6.0)
    inner_p = make_rounded_rect_poly(iw, id_, 3.0)

    bottom = extrude_poly(outer_p, INNER_WALL, 0.0)
    walls = extrude_poly(outer_p.difference(inner_p), ih, INNER_WALL)

    posts, holes, ears = [], [], []
    for sx in (-29.0, 29.0):
        for sy in (-24.5, 24.5):
            posts.append(make_cyl(3.0, 6.0, center=(-25.0 + sx, sy, INNER_WALL + 3.0)))
            holes.append(make_cyl(1.3, 8.0, center=(-25.0 + sx, sy, INNER_WALL + 3.0)))

    holes.append(make_cyl(18.0, 12.0, center=(ow / 2.0, 0, INNER_WALL + 22.0), axis='x'))
    for sy in (-16.0, 16.0):
        for sz in (-16.0, 16.0):
            holes.append(make_cyl(1.6, 12.0, center=(ow / 2.0, sy, INNER_WALL + 22.0 + sz), axis='x'))
    for sy in np.linspace(-30.0, 30.0, 6):
        holes.append(make_box(12.0, 4.0, 24.0, center=(-ow / 2.0, sy, INNER_WALL + 22.0)))
    holes.append(make_box(36.0, 12.0, 14.0, center=(0, -od / 2.0, INNER_WALL + 10.0)))

    for sx in (-45.0, 45.0):
        for sy in (-od / 2.0 - 6.0, od / 2.0 + 6.0):
            ears.append(extrude_poly(make_rounded_rect_poly(16.0, 14.0, 3.0, cx=sx, cy=sy), 4.0, 0.0))
            holes.append(make_cyl(2.1, 10.0, center=(sx, sy, 2.0)))

    box_mesh = bool_diff(bool_union([bottom, walls] + posts + ears), holes)

    lid_plate = extrude_poly(outer_p, INNER_WALL, 0.0)
    lip = extrude_poly(
        make_rounded_rect_poly(iw - 0.5, id_ - 0.5, 2.5).difference(
            make_rounded_rect_poly(iw - 4.5, id_ - 4.5, 2.0)
        ),
        3.0, INNER_WALL,
    )
    lid_holes = [make_box(4.0, 64.0, 8.0, center=(x, 0, 1.0)) for x in np.linspace(-48.0, 48.0, 9)]
    lid_mesh = bool_diff(bool_union([lid_plate, lip]), lid_holes)
    return box_mesh, lid_mesh


# ============================================================================
# 2. ВНЕШНИЙ КОРПУС НАСТОЯЩЕГО HOMI (по 8585/robot.js)
# ============================================================================

def build_homi_base():
    """
    Нижняя круглая платформа из robot.js (высота 0..1.27 * SCALE ≈ 184 мм,
    диаметр 2 * 1.67 * SCALE ≈ 484 мм).
    Сделана полой внутри, с центральной шахтой под профиль 2020,
    вырезами под 3 передних датчика и колёса.
    """
    S = SCALE
    outer_prof = [
        (1.20 * S, 0.0),
        (1.50 * S, 0.10 * S),
        (1.65 * S, 0.35 * S),
        (1.67 * S, 0.68 * S),
        (1.60 * S, 0.90 * S),
        (1.40 * S, 1.12 * S),
        (1.15 * S, 1.25 * S),
        (0.0,      1.27 * S),
    ]
    # Внутренняя полость (смещена внутрь на ~4 мм для лёгкой и быстрой печати)
    t_mm = 4.0 / S
    inner_prof = [
        (1.20 * S - 4.0, 4.0),
        (1.50 * S - 4.0, 0.10 * S + 3.0),
        (1.65 * S - 4.0, 0.35 * S),
        (1.67 * S - 4.0, 0.68 * S),
        (1.60 * S - 4.0, 0.90 * S),
        (1.40 * S - 4.0, 1.12 * S - 3.0),
        (1.15 * S - 4.0, 1.25 * S - 4.0),
        (0.0,            1.27 * S - 4.0),
    ]

    outer = make_lathe_solid(outer_prof, 64)
    inner = make_lathe_solid(inner_prof, 64)
    shell = bool_diff(outer, inner)

    # Передний выступающий блок датчиков (front-sensor-array, y = +1.56*S, z = 0.42*S)
    sensor_pod = make_box(0.82 * S, 0.24 * S, 0.34 * S, center=(0, 1.56 * S, 0.42 * S))
    shell = bool_union([shell, sensor_pod])

    # Центральная башня-стакан под алюминиевый профиль 2020
    hub = make_box(50.0, 50.0, 1.25 * S, center=(0, 0, 0.625 * S))
    shell = bool_union([shell, hub])

    holes = [
        # Сквозная шахта под профиль 2020
        make_box(PROFILE_2020, PROFILE_2020, 1.4 * S, center=(0, 0, 0.7 * S)),
        # 3 отверстия под передние датчики базы
        make_cyl(0.09 * S, 0.35 * S, center=(-0.33 * S, 1.65 * S, 0.42 * S), axis='y'),
        make_cyl(0.09 * S, 0.35 * S, center=(0.0,       1.65 * S, 0.42 * S), axis='y'),
        make_cyl(0.09 * S, 0.35 * S, center=(0.33 * S,  1.65 * S, 0.42 * S), axis='y'),
        # Арки под 2 ведущих колеса по бокам (X = +-1.45*S)
        make_box(0.45 * S, 0.70 * S, 0.55 * S, center=(-1.45 * S, 0, 0.25 * S)),
        make_box(0.45 * S, 0.70 * S, 0.55 * S, center=( 1.45 * S, 0, 0.25 * S)),
        # Задний сервисный/зарядный вырез
        make_box(0.48 * S, 0.25 * S, 0.20 * S, center=(0, -1.60 * S, 0.45 * S)),
    ]
    return bool_diff(shell, holes)


def build_homi_torso_and_arms():
    """
    Конусно-бочкообразное тело HOMI (tapered-shell из robot.js, y = 1.38..4.46 * SCALE -> ~200..646 мм)
    + нагрудный модуль (датчики среды + кнопка SOS)
    + две отдельные руки-плавники (left-arm, right-arm).
    """
    S = SCALE
    outer_prof = [
        (1.18 * S, 1.32 * S),
        (1.25 * S, 1.80 * S),
        (1.23 * S, 2.50 * S),
        (1.15 * S, 3.20 * S),
        (1.00 * S, 3.80 * S),
        (0.75 * S, 4.20 * S),
        (0.45 * S, 4.42 * S),
        (0.36 * S, 4.58 * S),
        (0.0,      4.60 * S),
    ]
    inner_prof = [
        (1.18 * S - 4.0, 1.32 * S + 4.0),
        (1.25 * S - 4.0, 1.80 * S),
        (1.23 * S - 4.0, 2.50 * S),
        (1.15 * S - 4.0, 3.20 * S),
        (1.00 * S - 4.0, 3.80 * S),
        (0.75 * S - 4.0, 4.20 * S),
        (0.45 * S - 4.0, 4.42 * S - 3.0),
        (0.0,            4.60 * S - 4.0),
    ]

    outer = make_lathe_solid(outer_prof, 64)
    inner = make_lathe_solid(inner_prof, 64)
    torso = bool_diff(outer, inner)

    # Нагрудный корпус-модуль (как в hommi-avatar.png и robot.js: y=3.7*S, z=+0.98*S)
    chest_pod = make_box(0.36 * S, 0.24 * S, 0.56 * S, center=(0, 1.02 * S, 3.65 * S))
    torso = bool_union([torso, chest_pod])

    # Внутренний стакан под профиль 2020 на дне и на вершине тела
    spine = make_box(42.0, 42.0, 3.28 * S, center=(0, 0, 2.95 * S))
    torso = bool_union([torso, spine])

    holes = [
        # Шахта профиля 2020
        make_box(PROFILE_2020, PROFILE_2020, 3.4 * S, center=(0, 0, 2.95 * S)),
        # Отверстие под кнопку SOS (Ø22.5 мм) на груди под модулем датчиков
        make_cyl(11.25, 0.45 * S, center=(0, 1.12 * S, 3.20 * S), axis='y'),
        # Вентиляционные прорези в нагрудном модуле для датчиков дыма/газа
        make_box(0.22 * S, 0.25 * S, 6.0, center=(0, 1.10 * S, 3.62 * S)),
        make_box(0.18 * S, 0.25 * S, 6.0, center=(0, 1.10 * S, 3.74 * S)),
        make_box(0.14 * S, 0.25 * S, 6.0, center=(0, 1.10 * S, 3.86 * S)),
        # Отверстие снизу и сзади для обслуживания электроники и вентиляции
        make_box(0.30 * S, 0.30 * S, 0.50 * S, center=(0, -1.16 * S, 2.90 * S)),
    ]
    torso = bool_diff(torso, holes)

    # Две скруглённые руки-плавники (отдельные печатные детали, крепятся по бокам тела)
    arms = {}
    for side, k in [("left", -1.0), ("right", 1.0)]:
        upper = make_sphere(0.21 * S, 0.38 * S, 0.92 * S, center=(0, 0, 0))
        lower = make_sphere(0.17 * S, 0.32 * S, 0.55 * S, center=(-k * 0.11 * S, 0, -0.60 * S))
        arm = bool_union([upper, lower])
        # Делаем плоскую опорную площадку со стороны корпуса для прикручивания
        trim = make_box(0.4 * S, 1.0 * S, 2.2 * S, center=(-k * 0.28 * S, 0, -0.3 * S))
        arm = bool_diff(arm, trim)
        arms[side] = arm

    return torso, arms["left"], arms["right"]


def build_homi_head():
    """
    Фирменная голова HOMI из robot.js (superSphere(0.55)):
    - Основная оболочка головы (полая, толщина стенки ~4 мм)
    - Вырез спереди под рамку визора / 8" экран
    - Верхний козырёк с 3 окнами (радар 60 ГГц)
    - Задняя перфорация динамика
    - Отдельная рамка визора (visor-gasket) и два круглых уха-модуля (ears).
    """
    S = SCALE
    hy = 5.63 * S  # центр головы по высоте (~816 мм)

    outer_h = make_supersphere(0.55, 1.50 * S, 1.32 * S, 1.27 * S)
    inner_h = make_supersphere(0.55, 1.50 * S - 4.0, 1.32 * S - 4.0, 1.27 * S - 4.0)
    outer_h.apply_translation([0, 0, hy])
    inner_h.apply_translation([0, 0, hy])

    head_shell = bool_diff(outer_h, inner_h)

    # Верхний козырёк радара на лбу (как на hommi-avatar.png и robot.js)
    crest = make_sphere(0.76 * S, 0.46 * S, 0.22 * S, center=(0, 0.72 * S, 6.72 * S))
    head_shell = bool_union([head_shell, crest])

    # Втулка снизу головы (шея) под профиль 2020 — заходит чуть глубже в дно головы для чистого стыка
    neck = make_cyl(0.44 * S, 0.50 * S, center=(0, 0, 4.55 * S))
    head_shell = bool_union([head_shell, neck])

    holes = [
        # Шахта шеи под профиль 2020
        make_box(PROFILE_2020, PROFILE_2020, 0.70 * S, center=(0, 0, 4.55 * S)),
        # Большой проём спереди под рамку визора и 8" экран (178 x 116 мм)
        make_box(178.0, 0.60 * S, 116.0, center=(0, 1.22 * S, hy - 0.02 * S)),
        # 3 круглых окна-колодца в верхнем козырьке (под объективы / индикаторы радара)
        make_cyl(0.09 * S, 0.35 * S, center=(-0.33 * S, 1.04 * S, 6.76 * S), axis='y'),
        make_cyl(0.09 * S, 0.35 * S, center=(0.0,       1.04 * S, 6.79 * S), axis='y'),
        make_cyl(0.09 * S, 0.35 * S, center=(0.33 * S,  1.04 * S, 6.76 * S), axis='y'),
        # Боковые посадочные отверстия под провода наушников-микрофонов
        make_cyl(14.0, 3.2 * S, center=(0, -0.05 * S, 5.85 * S), axis='x'),
        # Задние вентиляционные отверстия динамика
        make_box(0.75 * S, 0.40 * S, 6.0, center=(0, -1.25 * S, hy + 20.0)),
        make_box(0.75 * S, 0.40 * S, 6.0, center=(0, -1.25 * S, hy)),
        make_box(0.75 * S, 0.40 * S, 6.0, center=(0, -1.25 * S, hy - 20.0)),
    ]
    head_shell = bool_diff(head_shell, holes)

    # Отдельная серая рамка визора (visor-gasket, печатается отдельно другим цветом!)
    gasket_outer = make_supersphere(0.42, 1.15 * S, 0.22 * S, 0.88 * S)
    gasket_inner = make_box(174.0, 1.0 * S, 108.0, center=(0, 0, 0))
    visor_gasket = bool_diff(gasket_outer, gasket_inner)

    # Отдельный круглый модуль-ухо (печатается 2 шт. для левой и правой стороны)
    ear_base = make_cyl(0.50 * S, 0.24 * S, center=(0, 0, 0), axis='x')
    ear_groove = make_cyl(0.36 * S, 0.12 * S, center=(0.12 * S, 0, 0), axis='x')
    ear_module = bool_diff(ear_base, ear_groove)

    return head_shell, visor_gasket, ear_module


def main():
    base_dir = os.path.dirname(os.path.abspath(__file__))
    ensure_dirs(base_dir)
    print("=== Генерация 3D-корпусов НАСТОЯЩЕГО HOMI (рост 1000 мм) для Flashforge Adventurer 5M ===\n")

    # 1. ВНУТРЕННИЕ КОРПУСА ДЛЯ ДАТЧИКОВ
    radar_box, radar_lid = build_inner_radar_60ghz()
    save_stl(radar_box, os.path.join(base_dir, "stl/inner_sensors/inner_radar_60ghz_box.stl"))
    save_stl(radar_lid, os.path.join(base_dir, "stl/inner_sensors/inner_radar_60ghz_lid.stl"))

    env_box, env_lid = build_inner_env_sensors()
    save_stl(env_box, os.path.join(base_dir, "stl/inner_sensors/inner_env_sensors_box.stl"))
    save_stl(env_lid, os.path.join(base_dir, "stl/inner_sensors/inner_env_sensors_lid.stl"))

    ir_box = build_inner_front_ir_array()
    save_stl(ir_box, os.path.join(base_dir, "stl/inner_sensors/inner_front_ir_array_box.stl"))

    elec_box, elec_lid = build_inner_electronics_bay()
    save_stl(elec_box, os.path.join(base_dir, "stl/inner_sensors/inner_electronics_box.stl"))
    save_stl(elec_lid, os.path.join(base_dir, "stl/inner_sensors/inner_electronics_lid.stl"))

    # 2. ВНЕШНИЙ КОРПУС HOMI + АВТОНАРЕЗКА ПОД 220x220x220 ММ
    base_mesh = build_homi_base()
    torso_mesh, arm_l, arm_r = build_homi_torso_and_arms()
    head_mesh, visor_gasket, ear_module = build_homi_head()

    parts_to_slice = [
        ("outer_base", base_mesh),
        ("outer_torso", torso_mesh),
        ("outer_head", head_mesh),
        ("outer_visor_gasket", visor_gasket),
        ("outer_ear_module", ear_module),
        ("outer_arm_left", arm_l),
        ("outer_arm_right", arm_r),
    ]

    for name, m in parts_to_slice:
        slices = split_to_printer_bed(m, name, PRINTER_MAX_MM)
        for s_name, s_mesh in slices:
            save_stl(s_mesh, os.path.join(base_dir, f"stl/outer_shell/{s_name}.stl"))

    # 3. Полная 1:1 сборка-превью (для визуальной проверки силуэта HOMI)
    S = SCALE
    arm_l_w = arm_l.copy(); arm_l_w.apply_translation([-1.38 * S, 0.05 * S, 2.55 * S])
    arm_r_w = arm_r.copy(); arm_r_w.apply_translation([ 1.38 * S, 0.05 * S, 2.55 * S])
    gasket_w = visor_gasket.copy(); gasket_w.apply_translation([0, 1.32 * S, 5.61 * S])
    ear_l_w = ear_module.copy(); ear_l_w.apply_translation([-1.56 * S, -0.05 * S, 5.85 * S])
    ear_r_w = ear_module.copy(); ear_r_w.apply_translation([ 1.56 * S, -0.05 * S, 5.85 * S])

    preview = trimesh.util.concatenate([
        base_mesh, torso_mesh, head_mesh, arm_l_w, arm_r_w, gasket_w, ear_l_w, ear_r_w
    ])
    save_stl(preview, os.path.join(base_dir, "stl/homi_full_assembly_preview.stl"), check_printer=False)

    print("\nГотово! Настоящий HOMI нарезан на детали для Flashforge Adventurer 5M.")


if __name__ == "__main__":
    main()
