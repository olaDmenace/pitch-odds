"""Generate every PitchOdds app icon from one drawing: a three-panel football over a tick bar.

Run from the repo root (needs Pillow):

    python web/scripts/make_brand_icons.py

Writes the web brand PNGs (web/public/brand) and the Expo assets (mobile/assets): the iOS
icon (full-bleed, no transparency), the Android adaptive foreground / background / monochrome
layers, the favicons, the splash mark, web/app/icon.svg and the splash-screen trophies
(mobile/assets/trophies). Colours are the redesign tokens.

The ball is our own drawing: three curved panels in the brand colours on a white ball. The
trophies are generic shapes, deliberately not any real competition's cup - a real trophy is
somebody's trademark, and an app icon or splash that uses one is grounds for store rejection.
"""

from __future__ import annotations

import math
from pathlib import Path

from PIL import Image, ImageChops, ImageDraw, ImageFilter

ROOT = Path(__file__).resolve().parents[2]
SIGNAL = (255, 75, 31, 255)
HERO = (253, 205, 4, 255)  # brand yellow
INK = (14, 14, 14, 255)
WHITE = (255, 255, 255, 255)
CLEAR = (0, 0, 0, 0)
SS = 4  # supersample, then downscale, for clean edges

BLADES = (SIGNAL, INK, HERO)  # the three panels, clockwise from the top
RING = 0.075  # width of the round outline, as a fraction of the ball's radius
TICKS, FILLED = 7, 5


def _pol(cx: float, cy: float, r: float, deg: float) -> tuple[float, float]:
    a = math.radians(deg)
    return (cx + r * math.cos(a), cy + r * math.sin(a))


def blade(cx: float, cy: float, r: float, index: int, steps: int = 60) -> list[tuple[float, float]]:
    """Outline of one curved panel: it leaves the centre, widens, and turns into the rim."""
    base = -90 + 120 * index
    lead, trail = [], []
    for i in range(steps + 1):
        t = i / steps
        rad = r * (0.20 + 1.0 * t)  # runs past the rim; the ball clips it
        sweep = 135 * t
        width = 16 + 62 * math.sin(math.pi * min(1.0, t * 1.05)) ** 0.9
        lead.append(_pol(cx, cy, rad, base + sweep))
        trail.append(_pol(cx, cy, rad, base + sweep - width))
    return lead + trail[::-1]


def layout(s: float, scale: float, ticks: bool) -> tuple[float, float, float, float, float]:
    """(ball centre y, ball radius, tick bar top, tick height, tick bar width) on an s-wide square."""
    if not ticks:
        return s / 2, s * 0.37 * scale, 0.0, 0.0, 0.0
    r = s * 0.27 * scale
    tick_h = s * 0.085 * scale
    gap = s * 0.06 * scale
    top = (s - (2 * r + gap + tick_h)) / 2
    return top + r, r, top + 2 * r + gap, tick_h, r * 1.75


def _shade(s: int, cx: float, cy: float, r: float) -> Image.Image:
    """Light from the upper left: a soft highlight there, the far side falling into shadow."""
    layer = Image.new("RGBA", (s, s), CLEAR)
    grad = Image.radial_gradient("L")  # 0 at its centre, 255 at the edge
    # Shadow: centred on the lit side and wide enough that the far rim is the darkest part.
    span = int(r * 4.2)
    dark = grad.resize((span, span), Image.BILINEAR).point(lambda v: int((v / 255) ** 2.2 * 150))
    shadow = Image.new("RGBA", (span, span), (0, 0, 0, 255))
    shadow.putalpha(dark)
    layer.alpha_composite(shadow, (int(cx - r * 0.38 - span / 2), int(cy - r * 0.42 - span / 2)))
    # Highlight: a small bright spot on the lit shoulder.
    span = int(r * 1.5)
    lite = grad.resize((span, span), Image.BILINEAR).point(
        lambda v: int((1 - v / 255) ** 1.6 * 150)
    )
    glow = Image.new("RGBA", (span, span), (255, 255, 255, 255))
    glow.putalpha(lite)
    layer.alpha_composite(glow, (int(cx - r * 0.40 - span / 2), int(cy - r * 0.46 - span / 2)))
    return layer


def mark(
    size: int, scale: float = 1.0, ticks: bool = True, mono: tuple | None = None
) -> Image.Image:
    """The mark alone on a transparent square: the ball over a 7-tick bar (5 filled).

    `mono` draws everything flat in that one colour with the white panels left transparent -
    the Android themed-icon layer, where only the alpha channel is used.
    """
    s = size * SS
    cx = s / 2
    cy, r, bar_y, tick_h, bar_w = layout(s, scale, ticks)
    box = (cx - r, cy - r, cx + r, cy + r)
    disc = Image.new("L", (s, s), 0)
    ImageDraw.Draw(disc).ellipse(box, fill=255)

    ball = Image.new("RGBA", (s, s), CLEAR)
    d = ImageDraw.Draw(ball)
    if mono is None:
        d.ellipse(box, fill=WHITE)
    for i, colour in enumerate(BLADES):
        d.polygon(blade(cx, cy, r, i), fill=mono or colour)
    if mono is None:
        ball.alpha_composite(_shade(s, cx, cy, r))
    ball.putalpha(ImageChops.multiply(ball.getchannel("A"), disc))

    img = Image.new("RGBA", (s, s), CLEAR)
    if mono is None:
        # The ball's shadow on the ground, so it sits on the tile instead of floating.
        ground = Image.new("RGBA", (s, s), CLEAR)
        ImageDraw.Draw(ground).ellipse(
            (cx - r * 0.78, cy + r * 0.86, cx + r * 0.78, cy + r * 1.10), fill=(0, 0, 0, 70)
        )
        img.alpha_composite(ground.filter(ImageFilter.GaussianBlur(r * 0.05)))
    img.alpha_composite(ball)
    d = ImageDraw.Draw(img)
    d.ellipse(box, outline=mono or INK, width=max(1, round(r * RING)))
    if ticks:
        unit = bar_w / (TICKS * 3 + (TICKS - 1) * 2)  # 3-wide tick, 2-wide gap
        x0 = cx - bar_w / 2
        for i in range(TICKS):
            x = x0 + i * 5 * unit
            if mono:
                fill = mono if i < FILLED else (*mono[:3], 70)
            else:
                fill = SIGNAL if i < FILLED else HERO
            d.rounded_rectangle(
                (x, bar_y, x + 3 * unit, bar_y + tick_h), radius=unit * 0.5, fill=fill
            )
    return img.resize((size, size), Image.LANCZOS)


def flat(size: int, bg: tuple, scale: float = 1.0, radius: float = 0.0, ticks: bool = True):
    """The mark on a solid (optionally rounded) square."""
    base = Image.new("RGBA", (size * SS, size * SS), CLEAR)
    ImageDraw.Draw(base).rounded_rectangle(
        (0, 0, size * SS - 1, size * SS - 1), radius=size * SS * radius, fill=bg
    )
    base = base.resize((size, size), Image.LANCZOS)
    base.alpha_composite(mark(size, scale, ticks))
    return base


def svg_icon(size: int = 32) -> str:
    """web/app/icon.svg: the same drawing as vectors, on a rounded white tile."""
    cx = size / 2
    cy, r, bar_y, tick_h, bar_w = layout(size, 1.0, True)

    def hexa(c: tuple) -> str:
        return "#{:02X}{:02X}{:02X}".format(*c[:3])

    def pts(points: list) -> str:
        return " ".join(f"{x:.2f},{y:.2f}" for x, y in points)

    out = [
        f'<svg width="{size}" height="{size}" viewBox="0 0 {size} {size}" fill="none" '
        'xmlns="http://www.w3.org/2000/svg">',
        "  <title>PitchOdds</title>",
        "  <defs>",
        f'    <clipPath id="b"><circle cx="{cx}" cy="{cy:.2f}" r="{r:.2f}"/></clipPath>',
        f'    <radialGradient id="s" gradientUnits="userSpaceOnUse" cx="{cx - r * 0.38:.2f}" '
        f'cy="{cy - r * 0.42:.2f}" r="{r * 2.1:.2f}">',
        '      <stop offset=".35" stop-color="#000" stop-opacity="0"/>',
        '      <stop offset="1" stop-color="#000" stop-opacity=".55"/>',
        "    </radialGradient>",
        f'    <radialGradient id="h" gradientUnits="userSpaceOnUse" cx="{cx - r * 0.40:.2f}" '
        f'cy="{cy - r * 0.46:.2f}" r="{r * 0.75:.2f}">',
        '      <stop offset="0" stop-color="#FFF" stop-opacity=".6"/>',
        '      <stop offset="1" stop-color="#FFF" stop-opacity="0"/>',
        "    </radialGradient>",
        "  </defs>",
        f'  <rect width="{size}" height="{size}" rx="{size * 0.22:.2f}" fill="#FFFFFF"/>',
        f'  <circle cx="{cx}" cy="{cy:.2f}" r="{r:.2f}" fill="#FFFFFF"/>',
        '  <g clip-path="url(#b)">',
    ]
    out += [
        f'    <polygon points="{pts(blade(cx, cy, r, i, steps=24))}" fill="{hexa(c)}"/>'
        for i, c in enumerate(BLADES)
    ]
    out += [
        f'    <rect width="{size}" height="{size}" fill="url(#s)"/>',
        f'    <rect width="{size}" height="{size}" fill="url(#h)"/>',
        "  </g>",
        f'  <circle cx="{cx}" cy="{cy:.2f}" r="{r - r * RING / 2:.2f}" stroke="{hexa(INK)}" '
        f'stroke-width="{r * RING:.2f}"/>',
    ]
    unit = bar_w / (TICKS * 3 + (TICKS - 1) * 2)
    for i in range(TICKS):
        x = cx - bar_w / 2 + i * 5 * unit
        out.append(
            f'  <rect x="{x:.2f}" y="{bar_y:.2f}" width="{3 * unit:.2f}" height="{tick_h:.2f}" '
            f'rx="{unit * 0.5:.2f}" fill="{hexa(SIGNAL if i < FILLED else HERO)}"/>'
        )
    out += ["</svg>", ""]
    return "\n".join(out)


# ---------------------------------------------------------------- splash trophies


def trophy(kind: int, size: int = 360) -> Image.Image:
    """One generic trophy outline, white on transparent (the app tints it).

    Five made-up shapes. None copies a real competition's trophy.
    """
    s = size * SS
    img = Image.new("RGBA", (s, s), CLEAR)
    d = ImageDraw.Draw(img)
    cx = s / 2
    lw = round(s * 0.034)
    fg = WHITE

    def line(*xy: float, w: int = lw) -> None:
        d.line(xy, fill=fg, width=w)
        for x, y in zip(xy[::2], xy[1::2], strict=True):  # round caps
            d.ellipse((x - w / 2, y - w / 2, x + w / 2, y + w / 2), fill=fg)

    def base(y: float, half: float) -> None:
        line(cx - half, y, cx + half, y, w=round(lw * 1.6))

    def knob(y: float) -> None:
        k = lw * 1.5
        d.ellipse((cx - k, y - k, cx + k, y + k), fill=fg)

    top, foot = s * 0.14, s * 0.86
    if kind == 0:  # two-handled cup
        bw, bh = s * 0.40, s * 0.36
        hw = s * 0.13
        line(cx - bw / 2, top, cx + bw / 2, top)
        d.arc((cx - bw / 2, top - bh, cx + bw / 2, top + bh), 0, 180, fill=fg, width=lw)
        left = (cx - bw / 2 - hw, top + s * 0.02, cx - bw / 2 + hw, top + bh * 0.72)
        right = (cx + bw / 2 - hw, top + s * 0.02, cx + bw / 2 + hw, top + bh * 0.72)
        d.arc(left, 90, 270, fill=fg, width=lw)
        d.arc(right, 270, 90, fill=fg, width=lw)
        line(cx, top + bh, cx, foot - s * 0.04)
        base(foot, s * 0.16)
    elif kind == 1:  # tall goblet, no handles
        bw, bh = s * 0.30, s * 0.46
        line(cx - bw / 2, top, cx + bw / 2, top)
        d.arc((cx - bw / 2, top - bh, cx + bw / 2, top + bh), 0, 180, fill=fg, width=lw)
        line(cx, top + bh, cx, foot - s * 0.04)
        knob(top + bh + s * 0.07)
        base(foot, s * 0.13)
    elif kind == 2:  # shield on a plinth
        w, h = s * 0.42, s * 0.50
        pts = [
            (cx - w / 2, top),
            (cx + w / 2, top),
            (cx + w / 2, top + h * 0.50),
            (cx, top + h),
            (cx - w / 2, top + h * 0.50),
            (cx - w / 2, top),
        ]
        for a, b in zip(pts, pts[1:], strict=False):
            line(*a, *b)
        line(cx - w / 2, top + h * 0.24, cx + w / 2, top + h * 0.24)
        line(cx, top + h, cx, foot - s * 0.04)
        base(foot, s * 0.16)
    elif kind == 3:  # wide bowl with a star above
        bw, bh = s * 0.50, s * 0.22
        y = top + s * 0.20
        line(cx - bw / 2, y, cx + bw / 2, y)
        d.arc((cx - bw / 2, y - bh, cx + bw / 2, y + bh), 0, 180, fill=fg, width=lw)
        star = []
        for i in range(10):
            rr = s * (0.085 if i % 2 == 0 else 0.036)
            star.append(_pol(cx, top + s * 0.03, rr, -90 + 36 * i))
        d.polygon(star, fill=fg)
        line(cx, y + bh, cx, foot - s * 0.04)
        knob(y + bh + s * 0.09)
        base(foot, s * 0.18)
    else:  # column with a ball on top
        br = s * 0.12
        d.ellipse((cx - br, top - s * 0.02, cx + br, top - s * 0.02 + 2 * br), outline=fg, width=lw)
        y = top - s * 0.02 + 2 * br
        line(cx - s * 0.14, y + s * 0.03, cx + s * 0.14, y + s * 0.03)
        line(cx - s * 0.07, y + s * 0.03, cx - s * 0.10, foot - s * 0.04)
        line(cx + s * 0.07, y + s * 0.03, cx + s * 0.10, foot - s * 0.04)
        base(foot, s * 0.19)
    return img.resize((size, size), Image.LANCZOS)


def save(img: Image.Image, rel: str, opaque: bool = False) -> None:
    path = ROOT / rel
    path.parent.mkdir(parents=True, exist_ok=True)
    (img.convert("RGB") if opaque else img).save(path, optimize=True)
    print(f"wrote {rel} {img.size}")


def main() -> None:
    # Web: maskable-safe full-bleed squares (the browser / OS applies its own mask).
    for px in (192, 512, 1024):
        save(flat(px, WHITE), f"web/public/brand/icon-{px}.png", opaque=True)

    # iOS: full-bleed, no alpha (App Store rejects transparency); iOS rounds the corners.
    save(flat(1024, WHITE), "mobile/assets/icon.png", opaque=True)

    # Android adaptive: the launcher crops to the middle ~66%, so the mark is drawn smaller.
    save(mark(512, scale=0.72), "mobile/assets/adaptive-icon.png")
    save(mark(512, scale=0.72), "mobile/assets/android-icon-foreground.png")
    white = Image.new("RGBA", (512, 512), WHITE)
    save(white, "mobile/assets/android-icon-background.png", opaque=True)
    # Themed (monochrome) icon: Android tints it, only the alpha channel matters.
    save(mark(432, scale=0.72, mono=WHITE), "mobile/assets/android-icon-monochrome.png")

    # Android notification icon: the ball alone. Android draws it from the alpha channel only
    # and tints it with the colour set beside it in app.json.
    save(mark(96, scale=1.2, ticks=False, mono=WHITE), "mobile/assets/notification-icon.png")

    # Splash: a white tile with the mark, shown on the app's own background colour.
    save(flat(512, WHITE, scale=0.9, radius=0.22), "mobile/assets/splash-icon.png")
    # Favicon: too small for the tick bar.
    save(flat(48, WHITE, radius=0.2, ticks=False), "mobile/assets/favicon.png")

    # Web raster favicons, beside app/icon.svg. Crawlers that ignore <link rel="icon"> ask for
    # /favicon.ico directly, and search engines want a raster in a multiple of 48px.
    save(flat(96, WHITE, radius=0.22), "web/app/icon1.png")
    ico = flat(48, WHITE, radius=0.2, ticks=False)
    ico.save(ROOT / "web/app/favicon.ico", sizes=[(16, 16), (32, 32), (48, 48)])
    print("wrote web/app/favicon.ico (16, 32, 48)")
    (ROOT / "web/app/icon.svg").write_text(svg_icon(), encoding="utf-8", newline="\n")
    print("wrote web/app/icon.svg")

    # Splash-screen trophies: one is picked at random each launch (AnimatedSplash.tsx).
    for kind in range(5):
        save(trophy(kind), f"mobile/assets/trophies/trophy-{kind + 1}.png")


if __name__ == "__main__":
    main()
