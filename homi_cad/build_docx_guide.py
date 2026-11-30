"""
Генерирует наглядные 3D-рендеры из STL-моделей HOMI и собирает
подробную иллюстрированную инструкцию в формате Word (.docx).
"""

import os
import numpy as np
import trimesh
import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
from mpl_toolkits.mplot3d.art3d import Poly3DCollection

from docx import Document
from docx.shared import Inches, Pt, Cm, RGBColor
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.enum.table import WD_TABLE_ALIGNMENT
from docx.oxml import OxmlElement, parse_xml
from docx.oxml.ns import nsdecls, qn


BASE_DIR = os.path.dirname(os.path.abspath(__file__))
STL_DIR = os.path.join(BASE_DIR, "stl")
RENDER_DIR = os.path.join(BASE_DIR, "renders")
AVATAR_PNG = os.path.join(os.path.dirname(BASE_DIR), "8585", "assets", "hommi-avatar.png")
OUT_DOCX = os.path.join(BASE_DIR, "Инструкция_сборки_HOMI.docx")

os.makedirs(RENDER_DIR, exist_ok=True)


# ============================================================================
# 1. РЕНДЕРЫ 3D-МОДЕЛЕЙ
# ============================================================================

def plot_mesh_on_ax(ax, mesh, face_color="#e5e9ed", edge_color="#384250", step=3, elev=16, azim=65, title=""):
    v = mesh.vertices
    f = mesh.faces[::step]
    poly = Poly3DCollection(
        v[f], alpha=0.92, edgecolor=edge_color, linewidth=0.12, facecolor=face_color
    )
    ax.add_collection3d(poly)
    bmin, bmax = mesh.bounds
    center = 0.5 * (bmin + bmax)
    span = max(bmax - bmin) * 0.58
    ax.set_xlim(center[0] - span, center[0] + span)
    ax.set_ylim(center[1] - span, center[1] + span)
    ax.set_zlim(center[2] - span, center[2] + span)
    ax.set_box_aspect([1, 1, 1])
    ax.view_init(elev=elev, azim=azim)
    ax.set_xticks([])
    ax.set_yticks([])
    ax.set_zticks([])
    ax.set_axis_off()
    if title:
        ax.set_title(title, fontsize=10, fontweight="bold", color="#1f3a5f", pad=6)


def render_full_assembly():
    out = os.path.join(RENDER_DIR, "render_full_homi.png")
    m = trimesh.load(os.path.join(STL_DIR, "homi_full_assembly_preview.stl"))
    fig = plt.figure(figsize=(10, 6), facecolor="white")

    for idx, (az, ttl) in enumerate([(62, "Вид спереди (3/4), рост 1000 мм"), (-118, "Вид сзади (3/4)")], 1):
        ax = fig.add_subplot(1, 2, idx, projection="3d")
        v = m.vertices
        f = m.faces[::5]
        poly = Poly3DCollection(v[f], alpha=0.9, edgecolor="#384250", linewidth=0.08, facecolor="#e8edf2")
        ax.add_collection3d(poly)
        ax.set_xlim(-270, 270)
        ax.set_ylim(-270, 270)
        ax.set_zlim(0, 1020)
        ax.set_box_aspect([540, 540, 1020])
        ax.view_init(elev=14, azim=az)
        ax.set_xlabel("X (мм)", fontsize=8)
        ax.set_ylabel("Y (мм)", fontsize=8)
        ax.set_zlabel("Высота Z (мм)", fontsize=8)
        ax.tick_params(labelsize=7)
        ax.set_title(ttl, fontsize=11, fontweight="bold", color="#1f3a5f")

    plt.tight_layout()
    plt.savefig(out, dpi=180)
    plt.close(fig)
    print(f"Рендер сохранён: {out}")
    return out


def render_inner_boxes():
    out = os.path.join(RENDER_DIR, "render_inner_boxes.png")
    items = [
        ("inner_radar_60ghz_box.stl", "Радар 60 ГГц (в лоб головы)\n100 x 65 x 28 мм", "#cfe2f3"),
        ("inner_env_sensors_box.stl", "Датчики среды: дым, газ, темп.\n118 x 58 x 34 мм", "#d9ead3"),
        ("inner_front_ir_array_box.stl", "Передний блок ИК-датчиков базы\n154 x 38 x 32 мм", "#fce5cd"),
        ("inner_electronics_box.stl", "Отсек основной электроники + кулер\n140 x 126 x 46 мм", "#ead1dc"),
    ]
    fig = plt.figure(figsize=(10, 7.5), facecolor="white")
    for idx, (fname, title, col) in enumerate(items, 1):
        ax = fig.add_subplot(2, 2, idx, projection="3d")
        m = trimesh.load(os.path.join(STL_DIR, "inner_sensors", fname))
        plot_mesh_on_ax(ax, m, face_color=col, edge_color="#2a3542", step=1, elev=26, azim=48, title=title)
    plt.tight_layout()
    plt.savefig(out, dpi=180)
    plt.close(fig)
    print(f"Рендер сохранён: {out}")
    return out


def render_outer_exploded():
    out = os.path.join(RENDER_DIR, "render_outer_exploded.png")
    outer_dir = os.path.join(STL_DIR, "outer_shell")

    def load_group(prefix):
        meshes = [
            trimesh.load(os.path.join(outer_dir, fn))
            for fn in sorted(os.listdir(outer_dir))
            if fn.startswith(prefix) and fn.endswith(".stl")
        ]
        return trimesh.util.concatenate(meshes)

    base = load_group("outer_base_")
    torso = load_group("outer_torso_")
    head = load_group("outer_head_")
    gasket = load_group("outer_visor_gasket_")
    ear = trimesh.load(os.path.join(outer_dir, "outer_ear_module.stl"))

    fig = plt.figure(figsize=(11, 5.5), facecolor="white")
    parts = [
        (base, "1. База (16 сегментов)\nØ 484 мм, H 184 мм", "#3a3b3e", 22, 55),
        (torso, "2. Туловище (16 сегментов)\nКонус, гнездо SOS и грудь", "#e8edf2", 16, 65),
        (head, "3. Голова (16 сегментов)\nЭкран, козырёк радара", "#e8edf2", 16, 60),
        (gasket, "4. Рамка визора (4 части)\n+ Уши (2 шт.)", "#4a4a50", 14, 72),
    ]
    for idx, (m, ttl, col, el, az) in enumerate(parts, 1):
        ax = fig.add_subplot(1, 4, idx, projection="3d")
        step = 4 if idx < 4 else 2
        plot_mesh_on_ax(ax, m, face_color=col, edge_color="#1c2530", step=step, elev=el, azim=az, title=ttl)

    plt.tight_layout()
    plt.savefig(out, dpi=180)
    plt.close(fig)
    print(f"Рендер сохранён: {out}")
    return out


# ============================================================================
# 2. ВСПОМОГАТЕЛЬНЫЕ ФУНКЦИИ ДЛЯ WORD (.DOCX)
# ============================================================================

def set_cell_bg(cell, hex_color: str):
    shading = parse_xml(f'<w:shd {nsdecls("w")} w:fill="{hex_color}"/>')
    cell._tc.get_or_add_tcPr().append(shading)


def add_styled_table(doc, headers, rows, col_widths_cm=None):
    table = doc.add_table(rows=1 + len(rows), cols=len(headers))
    table.style = "Table Grid"
    table.alignment = WD_TABLE_ALIGNMENT.CENTER

    # Шапка
    hdr_cells = table.rows[0].cells
    for j, h in enumerate(headers):
        hdr_cells[j].text = ""
        p = hdr_cells[j].paragraphs[0]
        run = p.add_run(h)
        run.bold = True
        run.font.size = Pt(10)
        run.font.color.rgb = RGBColor(255, 255, 255)
        set_cell_bg(hdr_cells[j], "1F3A5F")

    # Строки
    for i, row in enumerate(rows):
        cells = table.rows[i + 1].cells
        bg = "F4F7FA" if i % 2 == 1 else "FFFFFF"
        for j, val in enumerate(row):
            cells[j].text = ""
            p = cells[j].paragraphs[0]
            run = p.add_run(str(val))
            run.font.size = Pt(9.5)
            set_cell_bg(cells[j], bg)

    if col_widths_cm:
        for row in table.rows:
            for j, w in enumerate(col_widths_cm):
                row.cells[j].width = Cm(w)

    doc.add_paragraph()
    return table


def add_callout(doc, title: str, text: str, bg_hex="EAF2F8", border_hex="2B6CB0"):
    tbl = doc.add_table(rows=1, cols=1)
    tbl.alignment = WD_TABLE_ALIGNMENT.CENTER
    cell = tbl.cell(0, 0)
    set_cell_bg(cell, bg_hex)
    tcPr = cell._tc.get_or_add_tcPr()
    borders = parse_xml(
        f'<w:tcBorders {nsdecls("w")}>'
        f'<w:left w:val="single" w:sz="24" w:space="0" w:color="{border_hex}"/>'
        f'<w:top w:val="none"/><w:right w:val="none"/><w:bottom w:val="none"/>'
        f'</w:tcBorders>'
    )
    tcPr.append(borders)
    p = cell.paragraphs[0]
    r1 = p.add_run(title + "\n")
    r1.bold = True
    r1.font.size = Pt(10.5)
    r1.font.color.rgb = RGBColor(31, 58, 95)
    r2 = p.add_run(text)
    r2.font.size = Pt(10)
    doc.add_paragraph()


def add_heading_styled(doc, text: str, level: int = 1):
    h = doc.add_heading(text, level=level)
    for r in h.runs:
        r.font.color.rgb = RGBColor(31, 58, 95) if level == 1 else RGBColor(43, 108, 176)
    return h


def add_picture_centered(doc, img_path: str, width_in: float, caption: str):
    if not os.path.exists(img_path):
        return
    p = doc.add_paragraph()
    p.alignment = WD_ALIGN_PARAGRAPH.CENTER
    p.add_run().add_picture(img_path, width=Inches(width_in))
    cap = doc.add_paragraph()
    cap.alignment = WD_ALIGN_PARAGRAPH.CENTER
    r = cap.add_run(caption)
    r.italic = True
    r.font.size = Pt(9)
    r.font.color.rgb = RGBColor(90, 100, 112)


# ============================================================================
# 3. СБОРКА WORD-ДОКУМЕНТА
# ============================================================================

def build_docx():
    img_full = render_full_assembly()
    img_inner = render_inner_boxes()
    img_outer = render_outer_exploded()

    doc = Document()

    # Поля страницы
    for sec in doc.sections:
        sec.top_margin = Cm(1.8)
        sec.bottom_margin = Cm(1.8)
        sec.left_margin = Cm(2.0)
        sec.right_margin = Cm(1.8)

    # Стиль основного шрифта
    normal = doc.styles["Normal"]
    normal.font.name = "Calibri"
    normal.font.size = Pt(10.5)

    # --- ТИТУЛЬНАЯ ШАПКА ---
    p_brand = doc.add_paragraph()
    r_brand = p_brand.add_run("H O M I   R O B O T I C S   •   П Р О И З В О Д С Т В Е Н Н А Я   И Н С Т Р У К Ц И Я")
    r_brand.bold = True
    r_brand.font.size = Pt(9.5)
    r_brand.font.color.rgb = RGBColor(43, 108, 176)

    title = doc.add_paragraph()
    r_title = title.add_run("Печать и сборка корпуса робота HOMI (1000 мм)")
    r_title.bold = True
    r_title.font.size = Pt(22)
    r_title.font.color.rgb = RGBColor(31, 58, 95)

    sub = doc.add_paragraph()
    r_sub = sub.add_run(
        "Полное руководство: 3D-печать на Flashforge Adventurer 5M (220×220×220 мм), "
        "внутренние корпуса датчиков, каркас на профиле 2020, склейка, армирование и финальная сборка."
    )
    r_sub.font.size = Pt(11)
    r_sub.font.color.rgb = RGBColor(80, 90, 105)

    # Вставляем оригинальный рендер HOMI и 3D-сборку
    if os.path.exists(AVATAR_PNG):
        add_picture_centered(doc, AVATAR_PNG, 2.3, "Рисунок 1 — Целевой внешний облик робота HOMI (из дизайн-проекта)")
    add_picture_centered(doc, img_full, 6.2, "Рисунок 2 — Полная 3D-модель корпуса HOMI в масштабе 1:1 (высота 1000 мм, ширина базы 484 мм)")

    doc.add_page_break()

    # --- РАЗДЕЛ 1: МАТЕРИАЛЫ И КРЕПЁЖ ---
    add_heading_styled(doc, "1. Что понадобится перед началом", level=1)
    doc.add_paragraph(
        "Корпус спроектирован так, чтобы пластик работал только как лёгкая внешняя оболочка, "
        "а всю механическую нагрузку (вес 12 кг и высоту 1 метр) нёс центральный алюминиевый стержень."
    )
    add_styled_table(
        doc,
        ["Компонент", "Количество / объём", "Назначение"],
        [
            ["Пластик PETG белый (#ECE8E3)", "~2.5–3.0 кг", "Верх базы, туловище, руки, голова"],
            ["Пластик PETG графитовый (#4A4A50)", "~1.5 кг", "Юбка базы, рамка визора, уши, боксы датчиков"],
            ["Алюминиевый профиль 2020", "1 шт., 850–900 мм", "Несущий позвоночник от дна базы до головы"],
            ["Уголки 2020 + сухари M4/M5", "4–6 комплектов", "Фиксация профиля в базе и крепление полок"],
            ["Винты M3 (10–16 мм) + гайки/втулки", "~50 шт.", "Крепление боксов датчиков, ушей, люков"],
            ["Винты M2.5 × 6 мм", "~20 шт.", "Монтаж плат внутри датчиковых боксов"],
            ["Клей Cosmofen CA-12 / эпоксидка", "1–2 флакона", "Склейка сегментов базы, тела и головы"],
            ["Паяльник + мелкая метал. сетка", "1 набор", "Армирование внутренних швов после склейки"],
            ["Автошпаклёвка, грунт, краска", "по желанию", "Затирка стыков нарезки под заводской вид"],
        ],
        col_widths_cm=[5.2, 3.8, 7.5],
    )

    # --- РАЗДЕЛ 2: ВНУТРЕННИЕ КОРПУСА ДЛЯ ДАТЧИКОВ ---
    add_heading_styled(doc, "2. Внутренние корпуса для датчиков (homi_cad/stl/inner_sensors/)", level=1)
    doc.add_paragraph(
        "Печатайте внутренние боксы первыми — на них удобно сразу примерить ваши реальные платы "
        "до печати большого внешнего корпуса."
    )
    add_picture_centered(doc, img_inner, 6.3, "Рисунок 3 — Внутренние корпуса датчиков и отсек электроники")
    add_styled_table(
        doc,
        ["Файл STL", "Размеры (мм)", "Куда ставится и особенности"],
        [
            ["inner_radar_60ghz_box.stl + _lid", "100 × 65 × 28", "Лобная часть головы за козырьком. Передняя стенка 1.4 мм (радиопрозрачна для 60 ГГц, без металла!)."],
            ["inner_env_sensors_box.stl + _lid", "118 × 58 × 34", "Внутри груди за вентиляционными прорезями. Сквозные жабры для датчиков дыма, газа и температуры."],
            ["inner_front_ir_array_box.stl", "154 × 38 × 32", "Передний выступ базы (3 круглых окна под ИК-датчики препятствий от 5 см)."],
            ["inner_electronics_box.stl + _lid", "140 × 126 × 46", "Крепится на профиль 2020 внутри нижней части тела. Посадка под SBC и кулер 40×40 мм."],
        ],
        col_widths_cm=[5.2, 2.8, 8.5],
    )

    # --- РАЗДЕЛ 3: ВНЕШНИЙ КОРПУС И ПЕЧАТЬ ---
    add_heading_styled(doc, "3. Внешний корпус и печать на Flashforge Adventurer 5M", level=1)
    doc.add_paragraph(
        "Все крупные узлы (база Ø484 мм, бочкообразное туловище, голова) автоматически нарезаны "
        "на детали не более 191 мм по каждой оси, чтобы свободно помещаться на стол 220×220×220 мм."
    )
    add_picture_centered(doc, img_outer, 6.4, "Рисунок 4 — Основные узлы внешнего корпуса (homi_cad/stl/outer_shell/)")

    add_styled_table(
        doc,
        ["Параметр Orca-Flashforge", "Рекомендуемое значение", "Зачем это нужно"],
        [
            ["Материал", "PETG", "Не ведёт без термокамеры, прочнее и термостойче PLA"],
            ["Сопло / Высота слоя", "0.4 мм (слой 0.20–0.24) или 0.6 мм", "Сопло 0.6 мм ускорит печать всего робота на ~35%"],
            ["Периметры (стенки)", "3 периметра (база — 4)", "Жёсткость оболочки при толщине стенки 4 мм"],
            ["Заполнение (Infill)", "15% Gyroid (база — 20–25%)", "Лёгкий верх и тяжёлый устойчивый низ"],
            ["Поддержки / Адгезия", "Tree (от стола) + Brim 5 мм", "Для арок колёс, проёма экрана и высоких секций"],
        ],
        col_widths_cm=[4.5, 4.8, 7.2],
    )

    add_callout(
        doc,
        "Важная подсказка для Orca-Flashforge:",
        "При загрузке 4 нижних угловых сегментов головы (outer_head_*_Bot_*) слайсер может предложить исправить сетку — "
        "нажмите правой кнопкой мыши по модели → «Fix model» (Восстановить) перед нарезкой."
    )

    doc.add_page_break()

    # --- РАЗДЕЛ 4: КАК ВСЁ ОБЪЕДИНИТЬ (СКЛЕЙКА И СБОРКА) ---
    add_heading_styled(doc, "4. Склейка сегментов и армирование швов", level=1)
    doc.add_paragraph(
        "Не склеивайте всего робота целиком! Соберите мелкие фрагменты в крупные разъёмные полукорпуса, "
        "чтобы внутри всегда оставался доступ для ремонта и замены плат:"
    )
    bullets = [
        "База (16 деталей outer_base_*): склейте отдельно нижнюю половину/юбку и верхнюю крышку-купол.",
        "Туловище (16 деталей outer_torso_*): склейте все передние сегменты (*_F_*) в единую переднюю скорлупу, а задние (*_B_*) — в съёмную заднюю крышку.",
        "Голова (16 деталей outer_head_*): склейте переднюю половину (лицо) и заднюю половину (затылок) — соединяются винтами M3 или магнитами.",
        "Накладки: склейте рамку визора (4 части outer_visor_gasket_*) и руки-плавники (outer_arm_left/right_Bot+Top).",
        "Армирование: после склейки Cosmofen CA-12 / эпоксидкой обязательно вплавьте паяльником с внутренней стороны шва мелкую металлическую сетку (или наложите стеклоткань на эпоксидке).",
    ]
    for b in bullets:
        doc.add_paragraph(b, style="List Bullet")

    add_heading_styled(doc, "5. Пошаговая сборка робота (снизу вверх)", level=1)

    add_heading_styled(doc, "Шаг 1. Скелет и база", level=2)
    for s in [
        "Установите алюминиевый профиль 2020 (850–900 мм) вертикально в центральную шахту базы и закрепите уголками.",
        "Разместите в нижней части базы два ведущих мотор-колеса, опорный ролик и аккумулятор (максимально низко для устойчивости).",
        "Вклейте или прикрутите inner_front_ir_array_box.stl в передний выступ базы напротив 3 круглых окон.",
        "Установите верхнюю крышку базы вокруг профиля 2020.",
    ]:
        doc.add_paragraph(s, style="List Number")

    add_heading_styled(doc, "Шаг 2. Туловище, электроника и датчики среды", level=2)
    for s in [
        "Наденьте переднюю скорлупу туловища на профиль 2020 и зафиксируйте её.",
        "Закрепите на профиле внутри тела бокс основной электроники inner_electronics_box.stl с одноплатником и кулером 40×40 мм.",
        "Установите за грудными прорезями бокс датчиков дыма/газа/температуры (inner_env_sensors_box.stl), а ниже в отверстие Ø22.5 мм — кнопку SOS.",
        "Проложите жгут проводов вверх вдоль профиля, закройте туловище задней крышкой и прикрутите по бокам руки-плавники.",
    ]:
        doc.add_paragraph(s, style="List Number")

    add_heading_styled(doc, "Шаг 3. Голова, экран и радар 60 ГГц", level=2)
    for s in [
        "Наденьте переднюю половину головы на верхний торец профиля 2020 и зафиксируйте шейную втулку.",
        "Вставьте 8-дюймовый экран в лицевой проём и закройте его спереди декоративной рамкой outer_visor_gasket.",
        "Закрепите inner_radar_60ghz_box.stl в лобной части за 3-глазковым козырьком тонкой стенкой (1.4 мм) вперёд. Металлических винтов перед антенной быть не должно!",
        "Смонтируйте микрофоны и динамики (в боковые уши outer_ear_module и к задней решётке).",
        "Подключите кабели к жгуту туловища и закройте затылочную крышку головы на винты M3.",
    ]:
        doc.add_paragraph(s, style="List Number")

    add_heading_styled(doc, "6. Финальная проверка перед включением", level=1)
    add_styled_table(
        doc,
        ["Проверка", "Что должно быть"],
        [
            ["Устойчивость", "Робот уверенно стоит на ровном полу и не заваливается при лёгком толчке."],
            ["Колёса", "Шины свободно крутятся в арках базы, не задевая пластик."],
            ["Радар 60 ГГц", "Перед антенной радара только чистый пластик (без металлических винтов и фольги)."],
            ["Датчики дыма/газа", "Грудные жабры не перекрыты проводами, воздух свободно поступает в бокс."],
            ["Охлаждение", "Кулер 40×40 мм в боксе электроники свободно забирает и выдувает воздух."],
        ],
        col_widths_cm=[4.5, 12.0],
    )

    doc.save(OUT_DOCX)
    print(f"\nWord-документ успешно создан: {OUT_DOCX}")


if __name__ == "__main__":
    build_docx()
