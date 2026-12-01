"""Generate every PitchOdds app icon from one drawing: an ink "P" over a tick bar, on signal orange.

Run from the repo root (needs Pillow and the Teko font the mobile app already installs):

    python web/scripts/make_brand_icons.py

Writes the web brand PNGs (web/public/brand) and the Expo assets (mobile/assets): the iOS
icon (full-bleed, no transparency), the Android adaptive foreground / background / monochrome
layers, the favicon and the splash mark. Colours are the redesign tokens.
"""

from __future__ import annotations

from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parents[2]
FONT = ROOT / "mobile/node_modules/@expo-google-fonts/teko/700Bold/Teko_700Bold.ttf"
SIGNAL = (255, 75, 31, 255)
INK = (14, 14, 14, 255)
WHITE = (255, 255, 255, 255)
CLEAR = (0, 0, 0, 0)
SS = 4  # supersample, then downscale, for clean edges


def mark(size: int, fg: tuple, scale: float = 1.0, ticks: bool = True) -> Image.Image:
    """The mark alone on a transparent square: "P" with a 7-tick bar beneath (5 filled)."""
    s = size * SS
    img = Image.new("RGBA", (s, s), CLEAR)
    d = ImageDraw.Draw(img)
    glyph_h = s * 0.50 * scale
    font = ImageFont.truetype(str(FONT), int(glyph_h / 0.70))  # Teko cap height ~0.70 em
    box = d.textbbox((0, 0), "P", font=font)
    gw, gh = box[2] - box[0], box[3] - box[1]
    tick_h = s * 0.085 * scale if ticks else 0
    gap = s * 0.055 * scale if ticks else 0
    total_h = gh + gap + tick_h
    top = (s - total_h) / 2
    # Optical centring: a P is heavier on the left, so nudge it right by 3% of its width.
    left = (s - gw) / 2 + gw * 0.03
    d.text((left - box[0], top - box[1]), "P", font=font, fill=fg)
    if ticks:
        n, filled = 7, 5
        bar_w = gw * 1.18
        unit = bar_w / (n * 3 + (n - 1) * 2)  # 3-wide tick, 2-wide gap
        x0 = (s - bar_w) / 2
        y0 = top + gh + gap
        faint = (*fg[:3], 70)
        for i in range(n):
            x = x0 + i * 5 * unit
            d.rounded_rectangle(
                (x, y0, x + 3 * unit, y0 + tick_h), radius=unit * 0.5, fill=fg if i < filled else faint
            )
    return img.resize((size, size), Image.LANCZOS)


def flat(size: int, bg: tuple, fg: tuple, scale: float = 1.0, radius: float = 0.0, ticks: bool = True):
    """The mark on a solid (optionally rounded) square."""
    base = Image.new("RGBA", (size * SS, size * SS), CLEAR)
    ImageDraw.Draw(base).rounded_rectangle(
        (0, 0, size * SS - 1, size * SS - 1), radius=size * SS * radius, fill=bg
    )
    base = base.resize((size, size), Image.LANCZOS)
    base.alpha_composite(mark(size, fg, scale, ticks))
    return base


def save(img: Image.Image, rel: str, opaque: bool = False) -> None:
    path = ROOT / rel
    (img.convert("RGB") if opaque else img).save(path, optimize=True)
    print(f"wrote {rel} {img.size}")


def main() -> None:
    # Web: maskable-safe full-bleed squares (the browser / OS applies its own mask).
    for px in (192, 512, 1024):
        save(flat(px, SIGNAL, INK), f"web/public/brand/icon-{px}.png", opaque=True)

    # iOS: full-bleed, no alpha (App Store rejects transparency); iOS rounds the corners.
    save(flat(1024, SIGNAL, INK), "mobile/assets/icon.png", opaque=True)

    # Android adaptive: the launcher crops to the middle ~66%, so the mark is drawn smaller.
    save(mark(512, INK, scale=0.72), "mobile/assets/adaptive-icon.png")
    save(mark(512, INK, scale=0.72), "mobile/assets/android-icon-foreground.png")
    save(Image.new("RGBA", (512, 512), SIGNAL), "mobile/assets/android-icon-background.png", opaque=True)
    # Themed (monochrome) icon: Android tints it, only the alpha channel matters.
    save(mark(432, WHITE, scale=0.72), "mobile/assets/android-icon-monochrome.png")

    # Splash: an orange tile with the mark, shown on the app's own background colour.
    save(flat(512, SIGNAL, INK, scale=0.9, radius=0.22), "mobile/assets/splash-icon.png")
    # Favicon: too small for the tick bar.
    save(flat(48, SIGNAL, INK, scale=1.25, radius=0.2, ticks=False), "mobile/assets/favicon.png")

    # Web raster favicons, beside app/icon.svg. Crawlers that ignore <link rel="icon"> ask for
    # /favicon.ico directly, and search engines want a raster in a multiple of 48px.
    save(flat(96, SIGNAL, INK, radius=0.22), "web/app/icon1.png")
    ico = flat(48, SIGNAL, INK, scale=1.25, radius=0.2, ticks=False)
    ico.save(ROOT / "web/app/favicon.ico", sizes=[(16, 16), (32, 32), (48, 48)])
    print("wrote web/app/favicon.ico (16, 32, 48)")


if __name__ == "__main__":
    main()
