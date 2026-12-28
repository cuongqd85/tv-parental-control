#!/usr/bin/env python3
"""
TV Guard v10.0 — Full HD 1080p (1920x1080) Comprehensive Feature & Setup Walkthrough Video Builder.

Builds a crisp 12-scene narrated Vietnamese Full HD showcase & tutorial video (~3m30s)
matching and upgrading the v9.8.0 cinema dark-navy visual design, with ZERO missing-glyph squares,
real embedded screenshots from docs/images/, realistic TV & Phone UI mockups, Microsoft Edge-TTS
voiceover, gentle ducked background music, and automatic Quality Gate verification.
"""

from __future__ import annotations

import asyncio
import hashlib
import json
import math
import os
import re
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path
from typing import Any

from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parent.parent
DOCS_IMG = ROOT / "docs" / "images"
OUT_DIR = ROOT / "release" / "v10.0.0"
VOICE_CACHE = OUT_DIR / "_showcase_voice_cache"
OUT_MP4 = OUT_DIR / "TVGuard-v10.0.0-GioiThieu-HuongDan-FullHD.mp4"

W, H, FPS = 1920, 1080, 30
VOICE = "vi-VN-HoaiMyNeural"
FADE_S = 0.45

# Color Palette (matching & upgrading v9.8.0 Cinema Navy UI)
C_BG_TOP = (8, 15, 32)
C_BG_BOT = (11, 21, 45)
C_CARD = (17, 29, 58)
C_CARD_DARK = (11, 20, 41)
C_BORDER = (39, 59, 102)
C_TEXT = (248, 250, 252)
C_MUTED = (148, 163, 184)
C_CYAN = (56, 189, 248)
C_BLUE = (59, 130, 246)
C_INDIGO = (99, 102, 241)
C_GREEN = (34, 197, 94)
C_AMBER = (245, 158, 11)
C_YELLOW = (250, 204, 21)
C_ROSE = (244, 63, 94)
C_PURPLE = (168, 85, 247)


def find_bin(name: str) -> str:
    hit = shutil.which(name)
    if hit:
        return hit
    candidates = [
        rf"C:\Users\{os.environ.get('USERNAME', 'Mr Cuong')}\Downloads\ffmpeg-9.1-essentials_build\bin\{name}.exe",
        rf"C:\ffmpeg\bin\{name}.exe",
    ]
    for c in candidates:
        if Path(c).exists():
            return c
    raise FileNotFoundError(f"Cannot find {name}")


def load_font(size: int, bold: bool = False) -> ImageFont.FreeTypeFont:
    win_fonts = Path(r"C:\Windows\Fonts")
    candidates = (
        ["segoeuib.ttf", "arialbd.ttf", "tahomabd.ttf"]
        if bold
        else ["segoeui.ttf", "arial.ttf", "tahoma.ttf"]
    )
    for fn in candidates:
        p = win_fonts / fn
        if p.exists():
            return ImageFont.truetype(str(p), size)
    return ImageFont.load_default()


def wrap_text(draw: ImageDraw.ImageDraw, text: str, font: ImageFont.FreeTypeFont, max_w: int) -> list[str]:
    lines: list[str] = []
    for para in text.split("\n"):
        words = para.split(" ")
        cur = ""
        for w in words:
            test = f"{cur} {w}".strip()
            bb = draw.textbbox((0, 0), test, font=font)
            if bb[2] - bb[0] <= max_w or not cur:
                cur = test
            else:
                lines.append(cur)
                cur = w
        if cur:
            lines.append(cur)
    return lines


def draw_text_block(
    draw: ImageDraw.ImageDraw,
    xy: tuple[int, int],
    text: str,
    font: ImageFont.FreeTypeFont,
    fill: tuple[int, int, int],
    max_w: int,
    line_gap: int = 8,
    max_lines: int | None = None,
) -> int:
    x, y = xy
    lines = wrap_text(draw, text, font, max_w)
    if max_lines is not None:
        lines = lines[:max_lines]
    ascent, descent = font.getmetrics()
    step = ascent + descent + line_gap
    for ln in lines:
        draw.text((x, y), ln, font=font, fill=fill)
        y += step
    return y


def draw_pill(
    draw: ImageDraw.ImageDraw,
    x: int,
    y: int,
    text: str,
    fill: tuple[int, int, int],
    text_color: tuple[int, int, int],
    outline: tuple[int, int, int] | None = None,
    font_size: int = 22,
    pad_x: int = 20,
    pad_y: int = 9,
) -> tuple[int, int]:
    f = load_font(font_size, bold=True)
    bb = draw.textbbox((0, 0), text, font=f)
    tw, th = bb[2] - bb[0], bb[3] - bb[1]
    w_box = tw + pad_x * 2
    h_box = th + pad_y * 2 + 4
    draw.rounded_rectangle(
        [x, y, x + w_box, y + h_box],
        radius=h_box // 2,
        fill=fill,
        outline=outline,
        width=2 if outline else 0,
    )
    draw.text((x + pad_x, y + pad_y - 2), text, font=f, fill=text_color)
    return w_box, h_box


def draw_circle_badge(
    draw: ImageDraw.ImageDraw,
    cx: int,
    cy: int,
    r: int,
    bg: tuple[int, int, int],
    label: str,
    fg: tuple[int, int, int] = (255, 255, 255),
    font_size: int = 24,
) -> None:
    draw.ellipse([cx - r, cy - r, cx + r, cy + r], fill=bg)
    f = load_font(font_size, bold=True)
    bb = draw.textbbox((0, 0), label, font=f)
    tw, th = bb[2] - bb[0], bb[3] - bb[1]
    draw.text((cx - tw // 2, cy - th // 2 - 3), label, font=f, fill=fg)


def paste_image_contained(
    canvas: Image.Image,
    img_path: Path,
    box: tuple[int, int, int, int],
    border_color: tuple[int, int, int] = C_BORDER,
    bg_color: tuple[int, int, int] = C_CARD_DARK,
) -> None:
    x0, y0, x1, y1 = box
    draw = ImageDraw.Draw(canvas)
    draw.rounded_rectangle([x0, y0, x1, y1], radius=22, fill=bg_color, outline=border_color, width=3)
    if not img_path.exists():
        return
    im = Image.open(img_path).convert("RGB")
    pad = 14
    avail_w = (x1 - x0) - pad * 2
    avail_h = (y1 - y0) - pad * 2
    im.thumbnail((avail_w, avail_h), Image.Resampling.LANCZOS)
    px = x0 + ((x1 - x0) - im.width) // 2
    py = y0 + ((y1 - y0) - im.height) // 2
    canvas.paste(im, (px, py))


def new_slide_canvas(
    badge_text: str,
    badge_color: tuple[int, int, int],
    title: str,
    scene_num: int,
    total_scenes: int,
    footer_text: str,
) -> tuple[Image.Image, ImageDraw.ImageDraw]:
    img = Image.new("RGB", (W, H), C_BG_TOP)
    draw = ImageDraw.Draw(img)
    for y in range(0, H, 6):
        t = y / H
        r = int(C_BG_TOP[0] + (C_BG_BOT[0] - C_BG_TOP[0]) * t)
        g = int(C_BG_TOP[1] + (C_BG_BOT[1] - C_BG_TOP[1]) * t)
        b = int(C_BG_TOP[2] + (C_BG_BOT[2] - C_BG_TOP[2]) * t)
        draw.rectangle([0, y, W, y + 6], fill=(r, g, b))

    # Top progress strip
    seg_w = W / total_scenes
    draw.rectangle([0, 0, int(seg_w * scene_num), 6], fill=badge_color)

    # Top header pill + scene counter
    draw_pill(draw, 72, 42, badge_text, (20, 42, 78), badge_color, outline=badge_color, font_size=22)
    f_meta = load_font(24, bold=True)
    meta = f"TV GUARD v10.0   •   {scene_num:02d}/{total_scenes:02d}"
    mb = draw.textbbox((0, 0), meta, font=f_meta)
    draw.text((W - 72 - (mb[2] - mb[0]), 52), meta, font=f_meta, fill=C_MUTED)

    # Main Title
    f_title = load_font(54, bold=True)
    draw.text((72, 114), title, font=f_title, fill=C_TEXT)

    # Bottom footer bar
    draw.rounded_rectangle([72, H - 86, W - 72, H - 30], radius=16, fill=C_CARD_DARK, outline=C_BORDER, width=2)
    f_foot = load_font(24, bold=False)
    draw.text((100, H - 72), footer_text, font=f_foot, fill=(203, 213, 225))
    return img, draw


# ==================== 12 RICH FULL HD SCENE RENDERERS ====================

def render_scene_01(out: Path) -> None:
    img, draw = new_slide_canvas(
        "GIỚI THIỆU TỔNG QUAN", C_CYAN,
        "TV Guard v10.0 — Quản lý TV, Tablet, TKB AI & Lời dặn Thầy Cô",
        1, 12,
        "Miễn phí 100% (0đ)  •  Điều khiển 4G/Wi-Fi  •  Song ngữ Việt–Anh  •  Android TV, Google TV & Máy tính bảng"
    )
    items = [
        ("4G", C_BLUE, "Quản lý con cái toàn diện từ xa", "Khóa tức thì, tổng giờ TV + Tablet, lịch cấm từng ngày T2–CN, chặn Shorts & Zalo/FB an toàn."),
        ("AI", C_GREEN, "Tự động lên Thời khóa biểu & Lịch học thêm", "Chụp 1 ảnh TKB giấy -> AI miễn phí tự tách lịch T2–CN, nhắc đồng phục & đồ cần mang tối hôm trước."),
        ("ZL", C_AMBER, "Lời dặn Thầy Cô Zalo chiếu nổi bật trên TV", "Dán chữ hoặc chụp ảnh tin Zalo cô giáo -> hiện rõ cho từng bé, tự dọn bài cũ theo lịch đi học."),
        ("EN", C_PURPLE, "Tắt thông báo bằng Remote PIN & Song ngữ Việt–Anh", "Nhập mã PIN phụ huynh ngay trên Remote TV để tắt thông báo (hoặc cài tắt trực tiếp trên TV)."),
    ]
    y = 212
    for tag, col, hd, sub in items:
        draw.rounded_rectangle([72, y, 930, y + 168], radius=20, fill=C_CARD, outline=col, width=2)
        draw_circle_badge(draw, 134, y + 84, 34, col, tag, font_size=24)
        draw.text((192, y + 24), hd, font=load_font(29, bold=True), fill=C_TEXT)
        draw_text_block(draw, (192, y + 66), sub, load_font(22), C_MUTED, 710, line_gap=5, max_lines=3)
        y += 188

    paste_image_contained(img, DOCS_IMG / "01-ecosystem.jpg", (968, 212, 1848, 944), border_color=C_CYAN)
    img.save(out, "PNG")


def render_scene_02(out: Path) -> None:
    img, draw = new_slide_canvas(
        "TRẢI NGHIỆM WEB 4G & SONG NGỮ", C_CYAN,
        "Web PWA 1 tay siêu gọn — Hỗ trợ Song ngữ Việt–Anh (VI / EN)",
        2, 12,
        "Chạy ngay trên trình duyệt iPhone / Android / PC  •  Nút chuyển nhanh EN / VI tự đồng bộ xuống màn hình TV"
    )
    # Left: Realistic Mobile Phone Mockup
    px0, py0, px1, py1 = 92, 206, 650, 948
    draw.rounded_rectangle([px0, py0, px1, py1], radius=34, fill=(244, 246, 250), outline=C_CYAN, width=4)
    # Phone top bar
    draw.rounded_rectangle([px0 + 18, py0 + 18, px1 - 18, py0 + 104], radius=20, fill=(255, 255, 255), outline=(218, 224, 236), width=2)
    draw.text((px0 + 38, py0 + 34), "TV Guard v10.0", font=load_font(26, bold=True), fill=(15, 23, 42))
    draw.text((px0 + 38, py0 + 68), "Online  •  TV Phòng Khách  |  Tablet", font=load_font(17), fill=(22, 163, 74))
    draw_pill(draw, px1 - 134, py0 + 36, "EN / VI", (79, 70, 229), (255, 255, 255), font_size=18, pad_x=14, pad_y=6)

    # Grouped cards inside phone
    rows = [
        ("H", C_BLUE, "Giới hạn ngày & Quỹ chung", "TV + Tablet: 45p/ngày • Kèm lời nhắc Bố/Mẹ"),
        ("L", C_INDIGO, "Lịch cấm từng ngày T2–CN", "21:30 -> 06:30 • +2 khung Ăn cơm & Học tối"),
        ("S", C_GREEN, "Bảng Học tập AI & Lời dặn Zalo", "2 bé • Nhắc mỗi 30p & Tự bật lúc 20:00"),
        ("Z", C_AMBER, "Zalo · Facebook · Messenger", "Chỉ Nhắn & Gọi • Chặn Video, Reels, Game"),
        ("R", C_PURPLE, "Tắt thông báo trên Remote TV", "Cần mã PIN phụ huynh (hoặc Tắt trực tiếp)"),
    ]
    ry = py0 + 124
    for ch, col, rtitle, rsub in rows:
        draw.rounded_rectangle([px0 + 20, ry, px1 - 20, ry + 104], radius=16, fill=(255, 255, 255), outline=(226, 232, 240), width=2)
        draw_circle_badge(draw, px0 + 62, ry + 52, 24, col, ch, font_size=20)
        draw.text((px0 + 104, ry + 20), rtitle, font=load_font(21, bold=True), fill=(15, 23, 42))
        draw.text((px0 + 104, ry + 54), rsub, font=load_font(16), fill=(100, 116, 139))
        ry += 114

    # Bottom 5 tabs inside phone
    draw.rounded_rectangle([px0 + 18, py1 - 68, px1 - 18, py1 - 16], radius=14, fill=(255, 255, 255), outline=(218, 224, 236), width=2)
    tabs = ["Điều khiển", "Học tập", "Ứng dụng", "Cảnh báo", "Cài đặt"]
    tw = (px1 - px0 - 44) // 5
    for idx, tb in enumerate(tabs):
        tx = px0 + 26 + idx * tw
        col = (79, 70, 229) if idx == 1 else (100, 116, 139)
        draw.text((tx + 6, py1 - 52), tb, font=load_font(16, bold=(idx == 1)), fill=col)

    # Right: 3 Detailed Cards
    rcards = [
        ("1. Không cần cài app nặng máy — Thêm ra màn hình chính",
         "Mở trực tiếp https://tv-control-e1d8e.web.app trên cả điện thoại Bố và Mẹ (iPhone / Android / PC), chọn 'Thêm vào màn hình chính' để dùng full-screen mượt như app Native."),
        ("2. Song ngữ Tiếng Việt & English toàn hệ thống (Mới v10.0)",
         "Bấm nút EN / VI ngay trên thanh trên cùng của Web 4G hoặc chọn trực tiếp trên TV. Toàn bộ giao diện Web, màn hình khóa PIN, Cảnh báo Bố/Mẹ, Bảng Học tập và Trang hướng dẫn đều tự chuyển sang Tiếng Anh mượt mà — sẵn sàng chia sẻ cho cộng đồng quốc tế!"),
        ("3. Bố cục 5 Tab tối ưu thao tác 1 ngón cái + Sáng/Tối",
         "Tách rạch ròi 5 tab: Điều khiển • Học tập • Ứng dụng • Cảnh báo • Cài đặt. Mọi mục nâng cao thu gọn 1 dòng, chạm vào mới mở chi tiết giúp ông bà và bố mẹ nhìn phát hiểu ngay."),
    ]
    cy = 216
    for hd, body in rcards:
        draw.rounded_rectangle([706, cy, 1848, cy + 224], radius=22, fill=C_CARD, outline=C_BORDER, width=2)
        draw.text((740, cy + 26), hd, font=load_font(30, bold=True), fill=C_CYAN)
        draw_text_block(draw, (740, cy + 78), body, load_font(23), (226, 232, 240), 1074, line_gap=7)
        cy += 248

    img.save(out, "PNG")


def render_scene_03(out: Path) -> None:
    img, draw = new_slide_canvas(
        "QUẢN LÝ CON CÁI TOÀN DIỆN", C_INDIGO,
        "Khóa 1 chạm  •  Quỹ giờ chung TV + Tablet  •  Lịch cấm T2–CN",
        3, 12,
        "Đồng bộ tức thì xuống cả TV & Tablet  •  Chống nhìn lén PIN trên TV (vòng tròn D-Pad) và Tablet (xáo trộn số)"
    )
    # 3 Quick Tiles top-left
    tiles = [
        (72, C_ROSE, "KHÓA NGAY", "Khóa toàn màn hình lập tức; mở lại từ xa +15p / +30p / +1g."),
        (378, C_BLUE, "GIỜ HỌC 60P", "Chỉ cho mở app Học tập & nhắn tin bố mẹ; ẩn toàn bộ game."),
        (684, C_AMBER, "KHÓA GIẢI TRÍ", "Chặn đồng loạt YouTube, TikTok, Game & Trình duyệt 1 chạm."),
    ]
    for tx, col, thd, tsub in tiles:
        draw.rounded_rectangle([tx, 208, tx + 286, 392], radius=18, fill=C_CARD, outline=col, width=3)
        draw.text((tx + 22, 232), thd, font=load_font(26, bold=True), fill=col)
        draw_text_block(draw, (tx + 22, 276), tsub, load_font(20), (226, 232, 240), 242, line_gap=5)

    # Detailed bullet card bottom-left
    draw.rounded_rectangle([72, 418, 970, 948], radius=22, fill=C_CARD, outline=C_BORDER, width=2)
    draw.text((104, 444), "Kiểm soát linh hoạt đúng nhịp sinh hoạt gia đình:", font=load_font(29, bold=True), fill=C_TEXT)
    pts = [
        "Thời lượng toàn máy mỗi ngày: Tự do | 30p | 45p | 60p | 90p | 120p + thưởng nhanh +15p.",
        "Tổng quỹ giờ chung TV + Tablet: Hết quỹ chung cả nhà tự dừng đồng loạt mọi thiết bị.",
        "Lịch cấm 3 chế độ: Chung mọi ngày • T2–6 & T7–CN • Lịch riêng từng thứ T2 đến Chủ Nhật.",
        "Thêm tối đa 4 khung cấm phụ trong ngày: Ăn cơm (18:00), Học tối (19:00), Ngủ trưa (12:00).",
        "Bảo mật chống lách Android 15: Watchdog tự phục hồi quyền Trợ năng & chống gỡ trên Tablet.",
        "Lưu sẵn Hồ sơ luật nhanh (VD: Ngày đi học / Cuối tuần / Kỳ thi) để chuyển đổi chỉ 1 chạm."
    ]
    py = 502
    for p in pts:
        draw.ellipse([106, py + 10, 118, py + 22], fill=C_CYAN)
        py = draw_text_block(draw, (134, py), p, load_font(22), (226, 232, 240), 806, line_gap=4) + 12

    paste_image_contained(img, DOCS_IMG / "02-lock-screens.jpg", (1000, 208, 1848, 948), border_color=C_INDIGO)
    img.save(out, "PNG")


def render_scene_04(out: Path) -> None:
    img, draw = new_slide_canvas(
        "LỌC NỘI DUNG & MẠNG XÃ HỘI AN TOÀN", C_GREEN,
        "Zalo · Facebook · Messenger 3 chế độ & Chặn YouTube Shorts",
        4, 12,
        "Giữ nguyên liên lạc an toàn với Bố Mẹ — Chặn triệt để Video ngắn, Reels, Shorts & Game tích hợp"
    )
    # Left Card: Social 3-mode
    draw.rounded_rectangle([72, 210, 954, 948], radius=22, fill=C_CARD, outline=C_GREEN, width=2)
    draw.text((104, 240), "Chế độ 3 mức riêng biệt cho từng app MXH", font=load_font(30, bold=True), fill=C_TEXT)
    apps = [
        ("Zalo", "Chỉ Nhắn tin & Gọi điện — Tự chặn Zalo Video, Khám phá, Nhật ký & Game"),
        ("Facebook", "Cho lướt tin cơ bản — Tự động chặn Facebook Reels, Watch/Video & Game"),
        ("Messenger", "Chỉ Nhắn tin & Gọi thoại/Video — Bảo vệ liên lạc với Bố Mẹ trong Giờ học"),
    ]
    ay = 308
    for name, desc in apps:
        draw.rounded_rectangle([104, ay, 922, ay + 190], radius=16, fill=C_CARD_DARK, outline=C_BORDER, width=2)
        draw.text((130, ay + 20), name, font=load_font(28, bold=True), fill=C_TEXT)
        draw_text_block(draw, (130, ay + 58), desc, load_font(20), C_MUTED, 760, line_gap=4)
        # 3-segment buttons visual
        bx = 130
        for lbl, active in [("Tự do", False), ("An toàn (Bật)", True), ("Khóa hẳn", False)]:
            fill = (21, 128, 61) if active else (30, 41, 59)
            outl = C_GREEN if active else C_BORDER
            draw.rounded_rectangle([bx, ay + 124, bx + 236, ay + 168], radius=10, fill=fill, outline=outl, width=2)
            draw.text((bx + (54 if active else 76), ay + 134), lbl, font=load_font(20, bold=active), fill=C_TEXT)
            bx += 252
        ay += 210

    # Right Card: YouTube Filter & Watch History
    draw.rounded_rectangle([986, 210, 1848, 948], radius=22, fill=C_CARD, outline=C_CYAN, width=2)
    draw.text((1020, 240), "Lọc YouTube, Nhật ký 50 video & Thống kê 7 ngày", font=load_font(30, bold=True), fill=C_TEXT)
    feats = [
        (C_ROSE, "Chặn tự động YouTube Shorts & Video ngắn (<= 65s)", "Ngăn trẻ cuốn vào vòng lặp video ngắn gây mất tập trung và giảm trí nhớ."),
        (C_GREEN, "Chế độ Whitelist — Chỉ xem kênh Bố Mẹ duyệt", "Hoặc Blacklist chặn kênh xấu độc lập; bấm 'Chặn kênh' ngay khi thấy video đang phát."),
        (C_CYAN, "Lọc theo từ khóa nhạy cảm & Nhật ký 50 video gần nhất", "Bố mẹ xem trực tiếp lịch sử video bé vừa xem trên điện thoại 4G bất cứ lúc nào."),
        (C_AMBER, "Biểu đồ thống kê thời gian xem 7 ngày trực quan", "Theo dõi xu hướng thời gian xem từng ngày của cả TV phòng khách lẫn Tablet."),
    ]
    fy = 310
    for col, fhd, fsub in feats:
        draw.rounded_rectangle([1020, fy, 1814, fy + 138], radius=16, fill=C_CARD_DARK, outline=col, width=2)
        draw.text((1048, fy + 18), fhd, font=load_font(25, bold=True), fill=col)
        draw_text_block(draw, (1048, fy + 60), fsub, load_font(21), (203, 213, 225), 736, line_gap=4)
        fy += 156

    img.save(out, "PNG")


def render_scene_05(out: Path) -> None:
    img, draw = new_slide_canvas(
        "MỚI TRÊN v10.0  •  TẮT THÔNG BÁO BẰNG REMOTE TV", C_AMBER,
        "Nhắc nhở Bố Mẹ & Tắt thông báo bằng PIN ngay trên điều khiển TV",
        5, 12,
        "Bố mẹ ngồi phòng khách tắt thông báo trong 2 giây bằng Remote (nhập PIN) — Hoặc bật tắt trực tiếp ngay trên TV!"
    )
    # Left: Parent Warning Overlay Mockup on TV
    draw.rounded_rectangle([72, 208, 1220, 948], radius=24, fill=(18, 22, 38), outline=C_AMBER, width=3)
    draw.text((104, 232), "MÀN HÌNH THÔNG BÁO BỐ / MẸ HIỆN TRÊN TV", font=load_font(22, bold=True), fill=C_AMBER)

    # Portrait box
    draw.rounded_rectangle([104, 286, 404, 690], radius=20, fill=(28, 36, 58), outline=C_AMBER, width=3)
    draw.ellipse([164, 344, 344, 524], fill=C_AMBER)
    draw.text((202, 412), "BỐ / MẸ", font=load_font(30, bold=True), fill=(15, 23, 42))
    draw.text((134, 556), "ẢNH GIA ĐÌNH DÙNG CHUNG", font=load_font(18, bold=True), fill=C_YELLOW)
    draw.text((126, 590), "Tải 1 lần -> đồng bộ TV & Tablet", font=load_font(16), fill=C_MUTED)

    # Message column
    draw_pill(draw, 438, 288, "ĐÃ XEM 15 PHÚT  •  NHẮC NHẸ", (66, 42, 16), C_YELLOW, outline=C_AMBER, font_size=19)
    draw.text((438, 354), "Con dừng xem nhé, Bố nhắc đấy!", font=load_font(36, bold=True), fill=(254, 243, 199))
    draw_text_block(
        draw, (438, 412),
        "Con nhớ hoàn thành bài tập tối nay và soạn sách vở cho ngày mai trước khi xem tiếp nhé! Video đã được tự động tạm dừng.",
        load_font(23), (226, 232, 240), 746, line_gap=7
    )
    # Buttons
    draw.rounded_rectangle([438, 578, 810, 650], radius=14, fill=(21, 128, 61), outline=C_GREEN, width=2)
    draw.text((472, 600), "Con tắt TV đi học bài ngay", font=load_font(23, bold=True), fill=C_TEXT)
    draw.rounded_rectangle([830, 578, 1184, 650], radius=14, fill=(180, 83, 9), outline=C_YELLOW, width=3)
    draw.text((854, 600), "[PIN] Nhập PIN để tắt & xem tiếp", font=load_font(21, bold=True), fill=C_TEXT)

    # Bottom dual-mode explanation inside left card
    draw.rounded_rectangle([104, 720, 1184, 916], radius=16, fill=C_CARD_DARK, outline=C_CYAN, width=2)
    draw.text((130, 740), "2 CHẾ ĐỘ TẮT THÔNG BÁO BẰNG ĐIỀU KHIỂN TV (Cài trực tiếp trên TV hoặc Web 4G):", font=load_font(23, bold=True), fill=C_CYAN)
    draw_text_block(
        draw, (130, 782),
        "1. Cần mã PIN phụ huynh (Mặc định): Bấm BACK hoặc OK trên điều khiển -> hiện bảng nhập PIN ngay trên TV. Trẻ không tự tắt được, bố mẹ tắt ngay trong 2 giây.\n"
        "2. Cho phép tắt trực tiếp bằng Remote: Bật ngay trong Cài đặt trên TV -> bấm BACK hoặc OK là đóng ngay.",
        load_font(21), (226, 232, 240), 1030, line_gap=8
    )

    # Right: Inline TV Remote PIN Prompt Mockup
    draw.rounded_rectangle([1254, 208, 1848, 948], radius=24, fill=(13, 23, 46), outline=C_CYAN, width=3)
    draw.text((1302, 238), "HỘP NHẬP PIN TRỰC TIẾP TRÊN TV", font=load_font(24, bold=True), fill=C_CYAN)
    draw.text((1290, 276), "Hỗ trợ phím số 0–9 & mũi tên D-Pad Remote", font=load_font(19), fill=C_MUTED)
    # Dots display
    draw.rounded_rectangle([1314, 326, 1788, 404], radius=14, fill=(24, 37, 66), outline=C_BORDER, width=2)
    for i in range(4):
        cx = 1430 + i * 82
        fill = C_CYAN if i < 2 else (71, 85, 105)
        draw.ellipse([cx - 14, 351, cx + 14, 379], fill=fill)
    # 3x4 keypad
    keys = ["1", "2", "3", "4", "5", "6", "7", "8", "9", "Xóa", "0", "OK"]
    for idx, k in enumerate(keys):
        r, c = divmod(idx, 3)
        kx0 = 1326 + c * 154
        ky0 = 432 + r * 92
        focused = (idx == 4)
        fill = (2, 132, 199) if focused else (30, 41, 59)
        outl = (255, 255, 255) if focused else C_BORDER
        tcol = C_GREEN if k == "OK" else (C_YELLOW if k == "Xóa" else C_TEXT)
        draw.rounded_rectangle([kx0, ky0, kx0 + 138, ky0 + 76], radius=12, fill=fill, outline=outl, width=3 if focused else 2)
        f_k = load_font(28, bold=True)
        kb = draw.textbbox((0, 0), k, font=f_k)
        draw.text((kx0 + (138 - (kb[2] - kb[0])) // 2, ky0 + 20), k, font=f_k, fill=tcol)

    draw.rounded_rectangle([1326, 816, 1772, 876], radius=12, fill=(51, 65, 85), outline=C_BORDER, width=2)
    draw.text((1462, 832), "Quay lại (BACK)", font=load_font(22, bold=True), fill=(226, 232, 240))
    draw.text((1306, 898), "Áp dụng cho cả Cảnh báo Bố/Mẹ & Bảng Học tập!", font=load_font(19, bold=True), fill=C_GREEN)
    img.save(out, "PNG")


def render_scene_06(out: Path) -> None:
    img, draw = new_slide_canvas(
        "TRỌNG TÂM  •  QUẢN LÝ HỌC TẬP ĐA CON TRÊN TV", C_CYAN,
        "Bảng Học Tập & Bài Cô Giao Tương Phản Cao — Hiện Tất Cả Các Bé",
        6, 12,
        "Hỗ trợ 1, 2, 3, 4+ bé tùy chọn  •  Hiện tất cả cùng lúc / Chỉ 1 bé / Xoay vòng  •  Tự cuộn đọc đủ 100% bài cô giao"
    )
    # Full TV Screen Frame
    draw.rounded_rectangle([72, 200, 1848, 956], radius=24, fill=(6, 16, 40), outline=C_CYAN, width=3)
    # TV Top bar
    draw.text((104, 224), "19:45   •   Thứ Hai, 28/12", font=load_font(30, bold=True), fill=C_TEXT)
    draw_pill(draw, 540, 220, "BẢNG HỌC TẬP & BÀI CÔ GIAO (3 BÉ)", (29, 78, 216), (224, 242, 254), outline=C_CYAN, font_size=21)
    draw_pill(draw, 1406, 220, "Chế độ: Cả 3 bé", (51, 65, 85), C_TEXT, outline=C_MUTED, font_size=20)
    draw_pill(draw, 1628, 220, "Đóng (PIN)", (180, 83, 9), C_TEXT, outline=C_YELLOW, font_size=20)

    kids = [
        ("Bé An  •  Lớp 4A", C_BLUE, "Học thêm: Tiếng Anh [17:30–19:00]",
         [("QUÁ GIỜ 19:00  •  Hạn cuối hôm nay", "Zalo cô giao: Làm 3 bài Toán phiếu cuối tuần & chép chính tả bài Tiếng Việt", C_ROSE),
          ("20:15  •  Đến T4 (30/12)", "Ôn 10 từ vựng Tiếng Anh Unit 8 chuẩn bị kiểm tra miệng", C_CYAN)],
         "Mai (Thứ Ba): Toán · Văn · Tiếng Anh · Thể dục",
         "MANG THEO / ĐỒNG PHỤC: Mặc đồng phục + Giày thể dục",
         "Ngày kia (T4): Kiểm tra 15p Lịch sử"),
        ("Bé Bông  •  Lớp 2B", C_PURPLE, "Học thêm: Vẽ sáng tạo [17:00–18:30]",
         [("19:30  •  Hạn cuối hôm nay", "Zalo cô giao: Đọc to bài Tập đọc trang 26 & viết 1 trang vở luyện chữ đẹp", C_AMBER),
          ("20:15", "Xếp hộp bút màu & giấy A4 vào cặp cho ngày mai", C_CYAN)],
         "Mai (Thứ Ba): Toán · Văn · Mỹ thuật · Âm nhạc",
         "MANG THEO: Hộp màu sáp + Vở vẽ A4",
         "Ngày kia (T4): Học bơi lúc 16:30 (mang kính bơi)"),
        ("Bé Bin  •  Lớp 6C", C_GREEN, "Học thêm: Toán nâng cao [18:00–19:30]",
         [("20:00  •  Hạn cuối hôm nay", "Zalo thầy giao: Làm 5 bài Hình học trang 51 & nộp bài Ngữ Văn trên Azota", C_ROSE),
          ("20:45  •  Đến T5 (31/12)", "Ôn đề cương Khoa học Tự nhiên chương 3", C_CYAN)],
         "Mai (Thứ Ba): Toán · Văn · KHTN · Tin học",
         "MANG THEO / ĐỒNG PHỤC: Sách Tin học + Đồng phục TD",
         "Ngày kia (T4): Kiểm tra 1 tiết Toán"),
    ]
    cw = 556
    for idx, (khead, accent, extra, tasks, tom, pack, da) in enumerate(kids):
        x0 = 104 + idx * (cw + 22)
        draw.rounded_rectangle([x0, 290, x0 + cw, 876], radius=18, fill=(14, 27, 60), outline=accent, width=3)
        draw.rounded_rectangle([x0 + 14, 304, x0 + cw - 14, 358], radius=12, fill=accent)
        draw.text((x0 + 30, 316), khead, font=load_font(25, bold=True), fill=C_TEXT)

        # Extra class box
        draw.rounded_rectangle([x0 + 14, 372, x0 + cw - 14, 422], radius=10, fill=(12, 74, 110), outline=C_CYAN, width=1)
        draw.text((x0 + 26, 384), extra, font=load_font(19, bold=True), fill=(224, 242, 254))

        # Task cards
        ty = 436
        for badge, body, bcol in tasks:
            draw.rounded_rectangle([x0 + 14, ty, x0 + cw - 14, ty + 124], radius=12, fill=(30, 41, 70), outline=bcol, width=2)
            draw.text((x0 + 26, ty + 10), badge, font=load_font(17, bold=True), fill=bcol)
            draw_text_block(draw, (x0 + 26, ty + 38), body, load_font(19, bold=True), C_TEXT, cw - 52, line_gap=4, max_lines=3)
            ty += 136

        # Tomorrow & Yellow Pack box
        draw_text_block(draw, (x0 + 18, 714), tom, load_font(18, bold=True), (125, 211, 252), cw - 36, line_gap=3, max_lines=2)
        draw.rounded_rectangle([x0 + 14, 766, x0 + cw - 14, 826], radius=10, fill=(113, 63, 18), outline=C_YELLOW, width=2)
        draw_text_block(draw, (x0 + 24, 774), pack, load_font(18, bold=True), (254, 240, 138), cw - 48, line_gap=2, max_lines=2)
        draw.text((x0 + 18, 838), da, font=load_font(17, bold=True), fill=(216, 180, 254))

    # TV Footer Banner with Remote Hint
    draw.rounded_rectangle([104, 892, 1816, 942], radius=12, fill=(15, 23, 42), outline=C_YELLOW, width=1)
    draw.text((126, 904), "Các con nhớ hoàn thành bài tập tối nay & soạn cặp cho ngày mai nhé!    •    Remote TV: Bấm BACK / OK -> Nhập PIN để tắt  |  Mũi tên Lên/Xuống để cuộn", font=load_font(20, bold=True), fill=(254, 240, 138))
    img.save(out, "PNG")


def render_scene_07(out: Path) -> None:
    img, draw = new_slide_canvas(
        "TRỌNG TÂM  •  TỰ ĐỘNG LÊN THỜI KHÓA BIỂU BẰNG AI", C_GREEN,
        "Chụp 1 Ảnh Thời Khóa Biểu & Lịch Học Thêm — AI Tự Lên Lịch 0đ",
        7, 12,
        "Hỗ trợ AI đa nhà cung cấp miễn phí (Groq 1–2s · Gemini · OpenRouter) + Kho Mẫu TKB chạm chọn môn 0đ tức thì"
    )
    # 3 Horizontal Steps
    steps = [
        ("BƯỚC 1: CHỤP ẢNH TKB", C_BLUE, "Chụp ảnh TKB giấy / Ảnh nhóm lớp",
         "Chọn tên bé (1, 2, 3+ bé) trong tab Học tập -> chụp trực tiếp tờ Thời khóa biểu giấy hoặc chọn ảnh từ thư viện điện thoại. Hệ thống tự nén ảnh an toàn (kể cả ảnh iPhone/Android dung lượng lớn)."),
        ("BƯỚC 2: AI ĐA NGUỒN BÓC TÁCH", C_GREEN, "Groq Llama Vision / Gemini / OpenRouter",
         "AI tự đọc chính xác từng môn Sáng / Chiều từ Thứ 2 đến Thứ 7, nhận diện ngày mặc đồng phục. Có sẵn kho Key dùng chung & hướng dẫn 3 bước tự thêm Key miễn phí (Groq ~1.000 lượt/ngày, chạy 1–2 giây)."),
        ("BƯỚC 3: TỰ ĐỘNG NHẮC ĐỒ MANG", C_AMBER, "Tự suy luận đồ dùng & Lịch học thêm",
         "Tối hôm trước, TV tự động nhắc soạn đúng đồ cho môn ngày mai: Thể dục -> Giày & áo TD; Mỹ thuật -> Hộp màu; Bơi -> Kính & đồ bơi + ghép chung Lịch học thêm (Tiếng Anh, Toán, Bóng đá...)."),
    ]
    sw = 568
    for i, (pill, col, hd, desc) in enumerate(steps):
        x0 = 72 + i * (sw + 36)
        draw.rounded_rectangle([x0, 210, x0 + sw, 594], radius=22, fill=C_CARD, outline=col, width=3)
        draw_pill(draw, x0 + 26, 236, pill, (15, 32, 62), col, outline=col, font_size=20)
        draw.text((x0 + 26, 304), hd, font=load_font(27, bold=True), fill=C_TEXT)
        draw_text_block(draw, (x0 + 26, 356), desc, load_font(22), (203, 213, 225), sw - 52, line_gap=7)

    # Bottom Box: Multi-Provider Free AI + Zero-Cost Quick Templates & Extra Classes
    draw.rounded_rectangle([72, 626, 1848, 948], radius=22, fill=C_CARD_DARK, outline=C_CYAN, width=2)
    draw.text((106, 654), "KHÔNG LO HẾT QUOTA AI — 3 LỚP DỰ PHÒNG HOÀN TOÀN 0Đ:", font=load_font(27, bold=True), fill=C_CYAN)

    cols = [
        (106, C_GREEN, "1. Tự động chuyển Key dự phòng", "Dán 1–2 Key miễn phí (Groq gsk_ / Gemini AIza / OpenRouter sk-or-) — tự đồng bộ chung cả điện thoại Bố & Mẹ. Key 1 hết lượt tự chuyển sang Key 2!"),
        (686, C_AMBER, "2. Kho Mẫu TKB + Chạm môn 0đ", "Không cần dùng AI vẫn lên lịch siêu nhanh: chọn Mẫu Tiểu học / THCS có sẵn, bấm chạm tên môn (Toán, Văn, Anh, Thể dục...) để điền trong 30 giây."),
        (1266, C_PURPLE, "3. Quản lý Lịch học thêm riêng", "Thêm các lớp học thêm ngoài giờ (chọn nhiều thứ, giờ bắt đầu–kết thúc, đồ cần mang) cho từng bé -> tự hiển thị nổi bật đúng ngày trên TV."),
    ]
    for cx, col, chd, csub in cols:
        draw.rounded_rectangle([cx, 710, cx + 548, 916], radius=16, fill=C_CARD, outline=col, width=2)
        draw.text((cx + 22, 728), chd, font=load_font(24, bold=True), fill=col)
        draw_text_block(draw, (cx + 22, 770), csub, load_font(20), (226, 232, 240), 504, line_gap=5)
    img.save(out, "PNG")


def render_scene_08(out: Path) -> None:
    img, draw = new_slide_canvas(
        "TRỌNG TÂM  •  LỜI DẶN THẦY CÔ ZALO THÔNG MINH", C_AMBER,
        "Dán / Chụp Tin Zalo Cô Giáo — Tự Cập Nhật & Dọn Bài Theo Ngày Học",
        8, 12,
        "Hiển thị đủ 100% nội dung cô dặn trên TV  •  Không cần nhớ xóa thủ công  •  Ngăn Bài cũ 7 ngày gia hạn 1 chạm"
    )
    # Left: Input from Zalo (Text or Screenshot)
    draw.rounded_rectangle([72, 210, 880, 948], radius=22, fill=C_CARD, outline=C_BLUE, width=3)
    draw_pill(draw, 104, 236, "NHẬN CẢ CHỮ LẪN ẢNH CHỤP ZALO", (15, 38, 76), C_CYAN, outline=C_CYAN, font_size=20)
    draw.text((104, 300), "Tin nhắn nhóm Zalo lớp (copy dán hoặc chụp ảnh):", font=load_font(25, bold=True), fill=C_TEXT)

    draw.rounded_rectangle([104, 350, 848, 690], radius=16, fill=(10, 19, 38), outline=C_BORDER, width=2)
    zalo_sample = (
        "Cô Hoa (GVCN Lớp 4A) — 20:05 tối Thứ Sáu:\n\n"
        "Chào bố mẹ lớp 4A, cuối tuần nhờ bố mẹ nhắc các con:\n"
        "1. Hoàn thành phiếu Toán ôn tập chương 2 (nộp Thứ Hai).\n"
        "2. Học thuộc bài thơ Tre Việt Nam trang 42.\n"
        "3. Thứ Tư tuần sau kiểm tra 15 phút Lịch sử.\n"
        "4. Thứ Hai mặc đồng phục trường & mang hộp màu cho tiết Mỹ thuật."
    )
    draw_text_block(draw, (130, 374), zalo_sample, load_font(22), (226, 232, 240), 694, line_gap=8)

    draw.rounded_rectangle([104, 718, 848, 916], radius=16, fill=(15, 35, 65), outline=C_GREEN, width=2)
    draw.text((130, 738), "Chạm 1 nút -> Tự tách rõ từng đầu việc cho đúng bé:", font=load_font(23, bold=True), fill=C_GREEN)
    draw_text_block(
        draw, (130, 780),
        "• Dán chữ Zalo: tách tự động 0đ tức thì không cần mạng AI.\n"
        "• Chụp ảnh màn hình tin nhắn dài: AI tự đọc trọn vẹn từng gạch đầu dòng và tự chọn hạn nộp tương ứng.",
        load_font(21), (226, 232, 240), 694, line_gap=6
    )

    # Right: Smart School-Calendar Lifecycle
    draw.rounded_rectangle([916, 210, 1848, 948], radius=22, fill=C_CARD, outline=C_AMBER, width=3)
    draw_pill(draw, 948, 236, "VÒNG ĐỜI TỰ CẬP NHẬT THEO LỊCH ĐI HỌC", (66, 38, 12), C_YELLOW, outline=C_AMBER, font_size=20)
    draw.text((948, 300), "Màn hình TV luôn sạch đẹp, không tồn đọng bài cũ:", font=load_font(26, bold=True), fill=C_TEXT)

    rules = [
        (C_CYAN, "Giao tối Thứ 2, 3, 4, 5  ->  Giữ đến hết tối ngày hôm sau",
         "VD: Cô giao bài tối Thứ 2 -> hiển thị xuyên Thứ 2 & hết tối Thứ 3 để con làm và mang nộp; sang sáng Thứ 4 tự động ẩn gọn cho bài mới."),
        (C_GREEN, "Giao tối Thứ 6, Thứ 7 hoặc Chủ Nhật  ->  Giữ đến hết Thứ Hai",
         "Cuối tuần các con làm bài rải rác và đầu tuần mới nộp, nên hệ thống tự giữ nguyên xuyên T6–T7–CN đến hết tối Thứ Hai."),
        (C_ROSE, "Bài giao nhiều ngày / Có hạn cụ thể  ->  Tự báo hạn cuối",
         "Tự nhận diện hạn nộp (VD: Thứ Tư kiểm tra, làm trong 3 ngày), hiện nhãn nổi bật [Còn 2 ngày] -> [Hạn cuối hôm nay!] và hỗ trợ chia phần theo từng ngày."),
        (C_PURPLE, "Ngăn 'Bài cũ (7 ngày)' — Không xóa mất oan",
         "Bài hết hạn tự biến khỏi TV nhưng vẫn lưu gọn 7 ngày trên điện thoại. Lỡ cô dời lịch nộp, bố mẹ bấm 1 chạm gia hạn +1 ngày là hiện lại ngay trên TV!"),
    ]
    ry = 358
    for col, rhd, rsub in rules:
        draw.rounded_rectangle([948, ry, 1816, ry + 132], radius=14, fill=C_CARD_DARK, outline=col, width=2)
        draw.text((974, ry + 14), rhd, font=load_font(23, bold=True), fill=col)
        draw_text_block(draw, (974, ry + 50), rsub, load_font(19), (203, 213, 225), 818, line_gap=4, max_lines=3)
        ry += 144
    img.save(out, "PNG")


def render_scene_09(out: Path) -> None:
    img, draw = new_slide_canvas(
        "HƯỚNG DẪN TRIỂN KHAI NHANH", C_BLUE,
        "Cài đặt hoàn chỉnh trong 3 bước (Chỉ mất 3 phút)",
        9, 12,
        "Không cần kiến thức kỹ thuật  •  Tự chọn 1 trong 4 phương án triển khai 0đ (LAN nội bộ / BYOC / Tailscale / Cloud 4G)"
    )
    steps = [
        ("BƯỚC 1: CÀI LÊN TV / TABLET", C_CYAN,
         "• Android TV / Google TV: Tải bộ TVGuard-AllInOne-Setup-v10.0.0.zip về máy tính Windows -> giải nén -> nhấp đúp TVGuard-Setup.bat (tự quét Wi-Fi LAN, cài APK & tự cấp đủ 3 quyền 1-Click).\n"
         "• Máy tính bảng Android: Tải trực tiếp file APK cài như app thường và bật 2 quyền Trợ năng + Hiển thị đè."),
        ("BƯỚC 2: GHÉP NỐI 4G QUA MÃ QR", C_GREEN,
         "• Mở app TV Guard trên TV/Tablet -> chọn 'Ghép nối 4G (QR)' để lấy Mã 6 ký tự.\n"
         "• Mở https://tv-control-e1d8e.web.app trên điện thoại Bố & Mẹ (chuyển EN / VI tùy thích) -> đăng nhập chung 1 tài khoản -> quét QR hoặc nhập mã 6 ký tự là kết nối ngay."),
        ("BƯỚC 3: THÔNG BÁO 2 MÁY, TKB & REMOTE PIN", C_AMBER,
         "• Cài app ntfy miễn phí trên cả 2 máy Bố & Mẹ, nhập chung 1 mã kênh để báo ngay cả khi khóa màn hình.\n"
         "• Vào tab Học tập thêm các bé, chụp ảnh TKB, dán tin Zalo cô giáo & chọn chế độ tắt thông báo bằng Remote PIN."),
    ]
    sy = 208
    for hd, col, txt in steps:
        draw.rounded_rectangle([72, sy, 996, sy + 232], radius=20, fill=C_CARD, outline=col, width=2)
        draw.text((104, sy + 20), hd, font=load_font(26, bold=True), fill=col)
        draw_text_block(draw, (104, sy + 64), txt, load_font(21), (226, 232, 240), 860, line_gap=6)
        sy += 252

    paste_image_contained(img, DOCS_IMG / "04-four-modes.jpg", (1026, 208, 1848, 948), border_color=C_BLUE)
    img.save(out, "PNG")


def render_scene_10(out: Path) -> None:
    img, draw = new_slide_canvas(
        "CẤU HÌNH TRỰC TIẾP TRÊN TV & ĐIỆN THOẠI", C_PURPLE,
        "Chủ Động Cấu Hình Ngay Trên TV Hoặc Đồng Bộ 2 Chiều Từ Điện Thoại",
        10, 12,
        "Mọi thay đổi trên TV tự đồng bộ lên điện thoại Bố Mẹ, và chỉnh trên điện thoại cập nhật xuống TV trong chưa đầy 1 giây"
    )
    # Left: Direct TV Settings
    draw.rounded_rectangle([72, 210, 944, 948], radius=22, fill=C_CARD, outline=C_PURPLE, width=3)
    draw_pill(draw, 104, 238, "CÀI ĐẶT TRỰC TIẾP TRÊN MÀN HÌNH TV", (46, 22, 78), (216, 180, 254), outline=C_PURPLE, font_size=20)
    draw.text((104, 300), "Mở app TV Guard trên TV (bảo vệ bằng PIN phụ huynh):", font=load_font(24, bold=True), fill=C_TEXT)
    tv_opts = [
        ("Tắt thông báo bằng Remote TV (Mới v10.0)", "Chuyển 1 chạm giữa 'Cần nhập mã PIN phụ huynh' và 'Cho phép tắt trực tiếp bằng Remote'."),
        ("Đổi Ngôn ngữ trực tiếp trên TV (Mới v10.0)", "Chọn Tiếng Việt / English / Tự động theo ngôn ngữ hệ thống Android TV."),
        ("Giới hạn tổng giờ & Giờ đi ngủ nhanh", "Chọn nhanh 30p–120p/ngày và bật/tắt khung giờ cấm ngay bằng điều khiển TV."),
        ("An toàn MXH & Xem thử Bảng Học tập", "Bật chặn Video/Game trong Zalo/FB và bấm xem thử Bảng Học tập hoặc Cảnh báo Bố Mẹ ngay."),
    ]
    ty = 356
    for ohd, osub in tv_opts:
        draw.rounded_rectangle([104, ty, 912, ty + 130], radius=14, fill=C_CARD_DARK, outline=C_BORDER, width=2)
        draw.text((130, ty + 16), ohd, font=load_font(23, bold=True), fill=(216, 180, 254))
        draw_text_block(draw, (130, ty + 54), osub, load_font(20), (203, 213, 225), 756, line_gap=4)
        ty += 144

    # Right: Phone 4G Settings
    draw.rounded_rectangle([976, 210, 1848, 948], radius=22, fill=C_CARD, outline=C_CYAN, width=3)
    draw_pill(draw, 1008, 238, "QUẢN TRỊ TỪ XA QUA WEB 4G (BỐ & MẸ)", (12, 42, 72), C_CYAN, outline=C_CYAN, font_size=20)
    draw.text((1008, 300), "Đầy đủ công cụ bảo mật & quản lý nhiều thiết bị:", font=load_font(24, bold=True), fill=C_TEXT)
    web_opts = [
        ("Tạo nhanh PIN ngẫu nhiên & Chống nhìn lén", "Đổi PIN 1 chạm khi bé vô tình nhìn thấy; chọn kiểu khóa D-pad + PIN hoặc chỉ PIN."),
        ("Thông báo đồng thời cả 2 máy Bố & Mẹ", "Báo ngay khi con bật TV/Tablet, mở YouTube/Game, xin thêm giờ hoặc cố tắt quyền Trợ năng."),
        ("Tải ảnh Bố & Mẹ 1 lần — Dùng chung cả nhà", "Tùy chỉnh câu nhắc riêng cho Bố & Mẹ, chọn 4 giao diện màu (Tối / Sáng / Đỏ / Tự động tăng mức)."),
        ("Kho Key AI miễn phí & Hồ sơ luật nhanh", "Quản lý Key Groq/Gemini/OpenRouter chung cho 2 máy và chuyển nhanh hồ sơ luật theo mùa học."),
    ]
    wy = 356
    for ohd, osub in web_opts:
        draw.rounded_rectangle([1008, wy, 1816, wy + 130], radius=14, fill=C_CARD_DARK, outline=C_BORDER, width=2)
        draw.text((1034, wy + 16), ohd, font=load_font(23, bold=True), fill=C_CYAN)
        draw_text_block(draw, (1034, wy + 54), osub, load_font(20), (203, 213, 225), 756, line_gap=4)
        wy += 144
    img.save(out, "PNG")


def render_scene_11(out: Path) -> None:
    img, draw = new_slide_canvas(
        "VẬN HÀNH TỰ ĐỘNG HÀNG NGÀY", C_GREEN,
        "Một Ngày Đồng Hành Thông Minh Cùng TV Guard & Auto-OTA",
        11, 12,
        "Tự động nhắc lịch học định kỳ, tự bật bảng soạn cặp lúc 20:00, tự dọn bài cũ & tự cập nhật phiên bản mới 1 chạm"
    )
    timeline = [
        ("07:00 SÁNG", C_CYAN, "Kiểm tra cặp & Đồng phục", "TV ưu tiên nhắc nhanh đồ dùng cần mang (giày Thể dục, hộp màu, đồng phục) trước khi ra khỏi nhà."),
        ("BAN NGÀY", C_GREEN, "Lọc Shorts & Nhắc 30p", "Chặn YouTube Shorts & Reels; cứ mỗi 30 phút xem TV tự hiện Bảng Học tập hoặc lời nhắc Bố/Mẹ."),
        ("20:00 TỐI", C_AMBER, "Tự bật Bảng Học & Zalo", "Tự mở Bảng Học tập tất cả các bé với đủ 100% lời dặn cô giáo để hoàn thành bài & soạn cặp cho ngày mai."),
        ("21:30 ĐÊM", C_ROSE, "Tự khóa Giờ ngủ T2–CN", "Tự chuyển sang màn hình khóa PIN đúng lịch từng thứ trong tuần — không cần giằng điều khiển hay quát mắng."),
    ]
    tw = 418
    for i, (tbadge, col, thd, tsub) in enumerate(timeline):
        x0 = 72 + i * (tw + 34)
        draw.rounded_rectangle([x0, 218, x0 + tw, 608], radius=22, fill=C_CARD, outline=col, width=3)
        draw_pill(draw, x0 + 24, 246, tbadge, col, (10, 16, 30), font_size=22)
        draw.text((x0 + 24, 320), thd, font=load_font(28, bold=True), fill=C_TEXT)
        draw_text_block(draw, (x0 + 24, 372), tsub, load_font(22), (203, 213, 225), tw - 48, line_gap=7)

    # Bottom Auto-OTA Banner
    draw.rounded_rectangle([72, 648, 1848, 944], radius=22, fill=C_CARD_DARK, outline=C_CYAN, width=2)
    draw.text((112, 682), "Tự động cập nhật Auto-OTA 1 chạm & Đồng bộ đa thiết bị trong gia đình", font=load_font(31, bold=True), fill=C_CYAN)
    draw_text_block(
        draw, (112, 742),
        "• Mỗi khi có phiên bản mới trên GitHub Releases (như bản v10.0.0), TV và Tablet tự động phát hiện và cho phép cập nhật chỉ bằng 1 chạm — hoặc bố mẹ bấm nút 'Cập nhật' ngay từ điện thoại 4G.\n"
        "• Thời khóa biểu, lời dặn thầy cô Zalo, ảnh chân dung Bố Mẹ và tổng quỹ giờ chung tự đồng bộ tức thì giữa mọi thiết bị trong nhà (dù đang ở chế độ Wi-Fi hay 4G).",
        load_font(24), (226, 232, 240), 1696, line_gap=10
    )
    img.save(out, "PNG")


def render_scene_12(out: Path) -> None:
    img, draw = new_slide_canvas(
        "TẢI MIỄN PHÍ NGAY HÔM NAY  •  VIỆT / ENGLISH", C_CYAN,
        "TV Guard v10.0 — Đồng Hành Nhẹ Nhàng Cùng Gia Đình Bạn",
        12, 12,
        "Mã nguồn mở MIT minh bạch  •  0đ vận hành  •  0 Quảng cáo  •  Không thu thập dữ liệu trẻ em  •  Hệ sinh thái Khoa Học Cùng Con"
    )
    draw.rounded_rectangle([72, 210, 960, 948], radius=22, fill=C_CARD, outline=C_CYAN, width=3)
    draw.text((110, 248), "Bắt đầu trải nghiệm miễn phí ngay:", font=load_font(34, bold=True), fill=C_TEXT)

    links = [
        ("Web Quản Lý 4G (Điện thoại Bố/Mẹ & PC — Việt / EN):", "https://tv-control-e1d8e.web.app", C_CYAN),
        ("Tải APK Sạch v10.0 & Bộ Cài 1-Click Windows (GitHub):", "https://github.com/cuongqd85/tv-parental-control", C_GREEN),
        ("Trang Hướng Dẫn Trực Quan Song Ngữ (4 chế độ cài 0đ):", "https://cuongqd85.github.io/tv-parental-control/", C_YELLOW),
    ]
    ly = 330
    for lbl, url, col in links:
        draw.rounded_rectangle([110, ly, 922, ly + 132], radius=16, fill=C_CARD_DARK, outline=col, width=2)
        draw.text((138, ly + 20), lbl, font=load_font(23, bold=True), fill=C_TEXT)
        draw.text((138, ly + 66), url, font=load_font(25, bold=True), fill=col)
        ly += 156

    draw_text_block(
        draw, (110, 816),
        "Chia sẻ video này tới các gia đình đang dùng Android TV & Tablet để cùng xây dựng thói quen xem màn hình lành mạnh và tự giác học tập cho các con nhé!",
        load_font(22, bold=True), (203, 213, 225), 812, line_gap=6
    )

    paste_image_contained(img, DOCS_IMG / "05-setup-coffee.jpg", (992, 210, 1848, 948), border_color=C_AMBER)
    img.save(out, "PNG")


SCENES = [
    (render_scene_01,
     "Chào mừng bạn đến với TV Guard phiên bản mười chấm không — giải pháp quản lý tivi, máy tính bảng, tự động lên thời khóa biểu bằng A I và chiếu lời dặn thầy cô lên tivi hoàn toàn miễn phí, không quảng cáo và nay đã hỗ trợ song ngữ Việt Anh."),
    (render_scene_02,
     "Trên điện thoại của bố và mẹ, giao diện web bốn gờ dạng thẻ nhóm sạch gọn thao tác một tay cực nhanh, không cần cài ứng dụng nặng máy. Chỉ cần một chạm nút E N hoặc V I ở góc trên để chuyển đổi giữa tiếng Việt và tiếng Anh, tự động đồng bộ ngôn ngữ xuống tivi giúp chia sẻ dễ dàng cho cả cộng đồng quốc tế."),
    (render_scene_03,
     "Về quản lý con cái toàn diện, ngay tại màn hình điều khiển bố mẹ có thể khóa toàn màn hình một chạm, bật giờ học sáu mươi phút chỉ cho mở ứng dụng học tập, đặt giới hạn tổng giờ xem chung giữa tivi và máy tính bảng, cùng lịch cấm riêng từng thứ từ thứ hai đến chủ nhật và thêm khung ăn cơm, học tối, ngủ trưa."),
    (render_scene_04,
     "TV Guard trang bị chế độ an toàn ba mức cho Zalo, Facebook và Messenger: cho phép con giữ liên lạc nhắn tin gọi điện với bố mẹ nhưng tự động chặn Zalo video, Facebook Reels và game tích hợp. Kết hợp chặn YouTube Shorts, lọc kênh do bố mẹ duyệt và xem nhật ký năm mươi video gần nhất."),
    (render_scene_05,
     "Một nâng cấp rất quan trọng ở bản mười chấm không là cách tắt thông báo ngay trên điều khiển tivi. Khi ảnh và lời nhắc của bố mẹ hoặc bảng học tập nổi lên, bố mẹ chỉ cần bấm nút quay lại hoặc ô kê trên điều khiển để nhập mã pin phụ huynh ngay trên tivi là tắt được ngay trong hai giây mà trẻ không tự tắt được. Hoặc bố mẹ cũng có thể bật chế độ cho phép tắt trực tiếp bằng điều khiển ngay trong mục cài đặt trên tivi."),
    (render_scene_06,
     "Điểm nhấn được phụ huynh yêu thích nhất là bảng nhắc lịch học đa con tương phản cao trên tivi. Hỗ trợ tùy chọn số lượng bé trong nhà, hiển thị tất cả các bé cùng lúc hoặc xoay vòng từng bé, hiện rõ lịch học thêm, toàn bộ bài tập cô giao có tự động cuộn mượt, môn học ngày mai cùng khung vàng nhắc đồ dùng và đồng phục cần soạn tối nay."),
    (render_scene_07,
     "Để bố mẹ không mất công nhập tay, chỉ cần vào tab Học tập và chụp một tấm ảnh thời khóa biểu giấy cùng lịch học thêm của từng bé. Trợ lý A I đa nguồn miễn phí như Groq chạy siêu nhanh một đến hai giây, Gemini hoặc OpenRouter sẽ tự động bóc tách lịch cả tuần từ thứ hai đến thứ bảy và tự suy luận đồ cần mang như giày thể dục, hộp màu hay đồng phục. Ngoài ra còn có kho mẫu chạm chọn môn không đồng ngay lập tức."),
    (render_scene_08,
     "Đặc biệt với lời dặn thầy cô trên nhóm Zalo lớp, bố mẹ chỉ cần dán đoạn chữ hoặc chụp ảnh màn hình tin nhắn. Hệ thống tự tách từng đầu việc chiếu nổi bật lên tivi và tự động dọn bài theo đúng lịch đi học thực tế: bài giao tối thứ hai đến thứ năm giữ đến hết tối hôm sau, bài giao cuối tuần tự giữ đến hết thứ hai, bài có hạn nhiều ngày tự hiện nhãn hạn cuối hôm nay và lưu dự phòng trong ngăn bài cũ bảy ngày để gia hạn một chạm khi cần."),
    (render_scene_09,
     "Cách triển khai vô cùng đơn giản chỉ với ba bước trong ba phút. Bước một, tải bộ cài một chạm trên máy tính Windows và chạy TVGuard gạch ngang Setup chấm bat để tự cài lên Android TV và cấp đủ quyền, hoặc cài file A P K trực tiếp lên máy tính bảng. Bước hai, mở web bốn gờ trên điện thoại bố mẹ rồi quét mã quy rờ sáu ký tự. Bước ba, bật thông báo nờ tê ép y miễn phí cho hai máy và chụp ảnh thời khóa biểu là hoàn tất. Hỗ trợ linh hoạt bốn chế độ từ Wi-Fi nội bộ đến Cloud bốn gờ."),
    (render_scene_10,
     "Bố mẹ hoàn toàn chủ động cấu hình ở cả hai nơi. Ngay trực tiếp trên tivi có sẵn nút chuyển chế độ tắt thông báo bằng điều khiển cần mã pin hay tắt trực tiếp, nút đổi ngôn ngữ Việt Anh, chỉnh giờ cấm và xem thử bảng học tập. Trên điện thoại bốn gờ hỗ trợ đổi nhanh mã pin ngẫu nhiên chống nhìn lén, đổi ảnh và lời nhắc riêng cho bố và mẹ, đồng thời lưu hồ sơ luật nhanh cho ngày đi học hoặc cuối tuần."),
    (render_scene_11,
     "Hàng ngày TV Guard vận hành tự động nhịp nhàng: bảy giờ sáng nhắc kiểm tra cặp sách và đồng phục, ban ngày lọc video ngắn và nhắc lịch học định kỳ, hai mươi giờ tối tự bật bảng học tập kèm đủ lời dặn cô giáo, và hai mươi mốt giờ ba mươi tự khóa giờ ngủ. Khi có phiên bản mới, tivi và máy tính bảng tự động cập nhật một chạm qua ô tô O T A từ GitHub Releases."),
    (render_scene_12,
     "TV Guard phiên bản mười chấm không hoàn toàn miễn phí, mã nguồn mở minh bạch và không quảng cáo. Hãy truy cập ngay các đường link trên màn hình hoặc ở bình luận đầu tiên để tải về, trải nghiệm và chia sẻ giải pháp đồng hành cùng con đầy nhẹ nhàng này tới nhiều gia đình hơn nhé. Cảm ơn bạn đã theo dõi."),
]


def synth_tts(text: str, idx: int, ffmpeg: str) -> Path:
    VOICE_CACHE.mkdir(parents=True, exist_ok=True)
    h = hashlib.sha256(f"v10_fullhd|{VOICE}|{text}".encode("utf-8")).hexdigest()[:12]
    out_wav = VOICE_CACHE / f"s{idx:02d}_{h}.wav"
    if out_wav.exists() and out_wav.stat().st_size > 4000:
        return out_wav

    with tempfile.NamedTemporaryFile(suffix=".mp3", delete=False) as tf:
        mp3_path = Path(tf.name)
    used_gtts = False
    try:
        try:
            import edge_tts

            async def _run():
                comm = edge_tts.Communicate(text, voice=VOICE, rate="+4%", pitch="+0Hz")
                await comm.save(str(mp3_path))

            asyncio.run(_run())
        except Exception:
            from gtts import gTTS
            used_gtts = True
            gTTS(text=text, lang="vi", slow=False).save(str(mp3_path))

        speed_flt = "atempo=1.10," if used_gtts else ""
        subprocess.run([
            ffmpeg, "-y", "-i", str(mp3_path),
            "-af",
            f"{speed_flt}silenceremove=start_periods=1:start_silence=0.05:start_threshold=-42dB,"
            "areverse,silenceremove=start_periods=1:start_silence=0.06:start_threshold=-42dB,areverse,"
            "highpass=f=85,equalizer=f=3000:t=q:w=1.2:g=2.2,dynaudnorm=f=150:g=8",
            "-ar", "44100", "-ac", "2", str(out_wav),
        ], check=True, stdout=subprocess.DEVNULL, stderr=subprocess.PIPE)
        return out_wav
    finally:
        mp3_path.unlink(missing_ok=True)


def probe_duration(path: Path, ffprobe: str) -> float:
    out = subprocess.check_output(
        [ffprobe, "-v", "error", "-show_entries", "format=duration", "-of", "default=noprint_wrappers=1:nokey=1", str(path)],
        text=True,
    ).strip()
    return float(out)


def generate_soft_bgm(out_wav: Path, duration_s: float, ffmpeg: str) -> None:
    """Generates a gentle warm ambient chord pad bed (zero external files, zero copyright risk)."""
    # Soft warm major7 pad harmonic blend filtered low so voiceover is 100% crisp
    expr = (
        "0.22*sin(2*PI*261.63*t)+0.16*sin(2*PI*329.63*t)+0.14*sin(2*PI*392.00*t)+0.10*sin(2*PI*493.88*t)"
        "*(0.65+0.35*sin(2*PI*0.18*t))"
    )
    subprocess.run([
        ffmpeg, "-y",
        "-f", "lavfi", "-i", f"aevalsrc='{expr}':s=44100:d={duration_s:.2f}",
        "-af", "lowpass=f=650,volume=0.14,afade=t=in:st=0:d=1.5,afade=t=out:st=" + f"{max(0.5, duration_s - 2.0):.2f}:d=2.0",
        "-ac", "2", str(out_wav),
    ], check=True, stdout=subprocess.DEVNULL, stderr=subprocess.PIPE)


def main() -> int:
    ffmpeg = find_bin("ffmpeg")
    ffprobe = find_bin("ffprobe")
    OUT_DIR.mkdir(parents=True, exist_ok=True)

    with tempfile.TemporaryDirectory(prefix="tvguard_v10_fullhd_") as td:
        tmp = Path(td)
        seg_files: list[tuple[Path, float]] = []
        vocal_events: list[tuple[Path, float]] = []
        cursor = 0.0

        print(f"[BUILD] Rendering 12 Full HD 1920x1080 scenes for TV Guard v10.0.0...", flush=True)
        for idx, (render_fn, narration) in enumerate(SCENES, start=1):
            slide_png = tmp / f"scene_{idx:02d}.png"
            render_fn(slide_png)
            wav = synth_tts(narration, idx, ffmpeg)
            v_dur = probe_duration(wav, ffprobe)
            dur = max(6.0, v_dur + 1.15)
            vocal_events.append((wav, cursor + 0.35))

            seg_mp4 = tmp / f"seg_{idx:02d}.mp4"
            # Fast crisp still-slide H.264 segment (zero text blur, blazing fast encode!)
            subprocess.run([
                ffmpeg, "-y", "-loop", "1", "-i", str(slide_png),
                "-t", f"{dur:.3f}", "-r", str(FPS),
                "-vf", "format=yuv420p",
                "-c:v", "libx264", "-preset", "fast", "-tune", "stillimage", "-crf", "19", "-an",
                str(seg_mp4),
            ], check=True, stdout=subprocess.DEVNULL, stderr=subprocess.PIPE)
            seg_files.append((seg_mp4, dur))
            cursor += dur - FADE_S
            print(f"  + Scene {idx:02d}/12 ready ({dur:.1f}s)", flush=True)

        total_dur = cursor + FADE_S
        print(f"[AUDIO] Mixing narration + gentle ambient pad ({total_dur:.1f}s)...", flush=True)
        bgm_wav = tmp / "bgm.wav"
        generate_soft_bgm(bgm_wav, total_dur + 1.0, ffmpeg)

        master_audio = tmp / "master_audio.wav"
        acmd = [ffmpeg, "-y", "-i", str(bgm_wav)]
        for vw, _ in vocal_events:
            acmd.extend(["-i", str(vw)])

        afp = []
        v_labels = []
        for idx_v, (_, start_s) in enumerate(vocal_events, start=1):
            ms = int(round(start_s * 1000))
            lbl = f"v{idx_v}"
            afp.append(f"[{idx_v}:a]adelay={ms}|{ms},volume=1.38[{lbl}]")
            v_labels.append(f"[{lbl}]")

        afp.append(f"{''.join(v_labels)}amix=inputs={len(v_labels)}:duration=longest:normalize=0,asplit=2[voc_main][voc_sc]")
        afp.append(
            f"[0:a]atrim=0:{total_dur:.3f},volume=0.22[bgm_lvl];"
            f"[bgm_lvl][voc_sc]sidechaincompress=threshold=0.02:ratio=4.5:attack=25:release=300[bgm_duck];"
            f"[bgm_duck][voc_main]amix=inputs=2:duration=first:normalize=0,alimiter=limit=0.95[afinal]"
        )
        acmd.extend([
            "-filter_complex", ";".join(afp),
            "-map", "[afinal]", "-t", f"{total_dur:.3f}",
            "-ar", "44100", "-ac", "2", str(master_audio),
        ])
        subprocess.run(acmd, check=True, stdout=subprocess.DEVNULL, stderr=subprocess.PIPE)

        print(f"[MUX] Crossfading 12 scenes into {OUT_MP4.name}...", flush=True)
        vcmd = [ffmpeg, "-y"]
        for sf, _ in seg_files:
            vcmd.extend(["-i", str(sf)])
        vcmd.extend(["-i", str(master_audio)])

        vfp = []
        v_prev = "0:v"
        offset = seg_files[0][1] - FADE_S
        for i in range(1, len(seg_files)):
            vn = f"vx{i}"
            vfp.append(f"[{v_prev}][{i}:v]xfade=transition=fade:duration={FADE_S:.2f}:offset={offset:.3f}[{vn}]")
            v_prev = vn
            offset += seg_files[i][1] - FADE_S

        audio_idx = len(seg_files)
        vcmd.extend([
            "-filter_complex", ";".join(vfp),
            "-map", f"[{v_prev}]", "-map", f"{audio_idx}:a",
            "-t", f"{total_dur:.3f}",
            "-c:v", "libx264", "-preset", "medium", "-crf", "20", "-pix_fmt", "yuv420p",
            "-c:a", "aac", "-b:a", "192k", "-movflags", "+faststart",
            str(OUT_MP4),
        ])
        subprocess.run(vcmd, check=True, stdout=subprocess.DEVNULL, stderr=subprocess.PIPE)

    # Final Quality Gate check
    dur = probe_duration(OUT_MP4, ffprobe)
    size_mb = round(OUT_MP4.stat().st_size / (1024 * 1024), 2)
    vd = subprocess.run([ffmpeg, "-i", str(OUT_MP4), "-af", "volumedetect", "-f", "null", "-"], capture_output=True, text=True)
    m = re.search(r"mean_volume:\s*([-\d.]+)\s*dB", vd.stderr)
    vol_db = m.group(1) if m else "?"
    print(f"\n[DONE] {OUT_MP4}")
    print(f"       1920x1080 Full HD | {dur:.1f}s ({dur/60:.2f} min) | {size_mb} MB | mean_volume={vol_db} dB")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
