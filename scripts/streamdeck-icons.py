#!/usr/bin/env python3
"""Zeichnet die Symbole für das Stream-Deck-Plugin (StreamDeck/de.tagwerk.sdPlugin/imgs).
Aufruf: python3 scripts/streamdeck-icons.py  (braucht Pillow)"""
import math
import os
from PIL import Image, ImageDraw

ROOT = os.path.join(os.path.dirname(__file__), "..", "StreamDeck", "de.tagwerk.sdPlugin", "imgs")
BG = (28, 27, 26, 255)
ACCENT = (247, 160, 72, 255)
LIGHT = (236, 230, 222, 255)
S = 4  # Überabtastung für weiche Kanten


def canvas(size, background=True):
    image = Image.new("RGBA", (size * S, size * S), BG if background else (0, 0, 0, 0))
    return image, ImageDraw.Draw(image)


def finish(image, size, path):
    image.resize((size, size), Image.LANCZOS).save(path)


def glyph(name, d, c, r, color):
    """Zeichnet ein Symbol um den Mittelpunkt c mit Radius r."""
    cx, cy = c
    w = max(2, int(r * 0.16))
    if name == "timer":
        d.ellipse([cx - r, cy - r * 0.85, cx + r, cy + r * 1.15], outline=color, width=w)
        d.rectangle([cx - r * 0.18, cy - r * 1.25, cx + r * 0.18, cy - r * 1.0], fill=color)
        d.line([cx, cy + r * 0.15, cx, cy - r * 0.45], fill=color, width=w)
        d.line([cx, cy + r * 0.15, cx + r * 0.42, cy + r * 0.38], fill=color, width=w)
    elif name == "stopp":
        d.rounded_rectangle([cx - r * 0.75, cy - r * 0.75, cx + r * 0.75, cy + r * 0.75], radius=r * 0.18, fill=color)
    elif name == "pause":  # Tasse: Mittagspause
        d.rounded_rectangle([cx - r * 0.8, cy - r * 0.2, cx + r * 0.45, cy + r * 0.95], radius=r * 0.25, outline=color, width=w)
        d.arc([cx + r * 0.2, cy - r * 0.05, cx + r * 0.95, cy + r * 0.6], start=-90, end=90, fill=color, width=w)
        for dx in (-0.45, -0.15, 0.15):
            d.line([cx + r * dx, cy - r * 0.45, cx + r * dx, cy - r * 0.95], fill=color, width=max(1, w // 2))
    elif name == "musik":
        d.ellipse([cx - r * 0.85, cy + r * 0.25, cx - r * 0.15, cy + r * 0.85], fill=color)
        d.line([cx - r * 0.2, cy + r * 0.55, cx - r * 0.2, cy - r * 0.9], fill=color, width=w)
        d.polygon([(cx - r * 0.2, cy - r * 0.9), (cx + r * 0.7, cy - r * 0.55), (cx + r * 0.7, cy - r * 0.25), (cx - r * 0.2, cy - r * 0.55)], fill=color)
    elif name == "weiter":
        for dx in (-0.85, -0.1):
            d.polygon([(cx + r * dx, cy - r * 0.6), (cx + r * (dx + 0.7), cy), (cx + r * dx, cy + r * 0.6)], fill=color)
        d.rectangle([cx + r * 0.65, cy - r * 0.6, cx + r * 0.85, cy + r * 0.6], fill=color)
    elif name == "erfassen":
        d.ellipse([cx - r, cy - r, cx + r, cy + r], outline=color, width=w)
        d.line([cx - r * 0.5, cy, cx + r * 0.5, cy], fill=color, width=w)
        d.line([cx, cy - r * 0.5, cx, cy + r * 0.5], fill=color, width=w)
    elif name == "fokus":
        d.ellipse([cx - r, cy - r, cx + r, cy + r], outline=color, width=w)
        d.ellipse([cx - r * 0.55, cy - r * 0.55, cx + r * 0.55, cy + r * 0.55], outline=color, width=w)
        d.ellipse([cx - r * 0.15, cy - r * 0.15, cx + r * 0.15, cy + r * 0.15], fill=color)
    elif name == "erledigt":
        d.line([(cx - r * 0.75, cy), (cx - r * 0.2, cy + r * 0.55), (cx + r * 0.8, cy - r * 0.6)], fill=color, width=int(w * 1.3), joint="curve")
    elif name == "naechste":
        for i, dy in enumerate((-0.6, 0.0, 0.6)):
            x0 = cx - r * 0.85
            d.line([x0, cy + r * dy, x0 + r * (0.9 if i != 1 else 0.6), cy + r * dy], fill=color, width=w)
        d.polygon([(cx + r * 0.25, cy - r * 0.35), (cx + r * 0.9, cy), (cx + r * 0.25, cy + r * 0.35)], fill=color)
    elif name == "pomodoro":
        d.ellipse([cx - r * 0.9, cy - r * 0.65, cx + r * 0.9, cy + r * 0.95], fill=color)
        leaf = (120, 190, 110, 255)
        d.polygon([(cx, cy - r * 0.55), (cx - r * 0.45, cy - r * 0.95), (cx, cy - r * 0.75), (cx + r * 0.45, cy - r * 0.95)], fill=leaf)
    elif name == "aufgabe":  # Kreis mit Start-Dreieck: eine bestimmte Aufgabe starten
        d.ellipse([cx - r, cy - r, cx + r, cy + r], outline=color, width=w)
        d.polygon([(cx - r * 0.3, cy - r * 0.5), (cx + r * 0.55, cy), (cx - r * 0.3, cy + r * 0.5)], fill=color)
    elif name == "heute":  # Fortschrittsring
        d.ellipse([cx - r, cy - r, cx + r, cy + r], outline=(90, 84, 78, 255), width=w)
        d.arc([cx - r, cy - r, cx + r, cy + r], start=-90, end=170, fill=color, width=w)
        d.line([cx, cy - r * 0.45, cx, cy + r * 0.05], fill=color, width=w)
        d.line([cx, cy + r * 0.05, cx + r * 0.35, cy + r * 0.3], fill=color, width=w)
    elif name == "termin":  # Kalenderblatt
        d.rounded_rectangle([cx - r * 0.9, cy - r * 0.7, cx + r * 0.9, cy + r * 0.9], radius=r * 0.18, outline=color, width=w)
        d.rectangle([cx - r * 0.9, cy - r * 0.7, cx + r * 0.9, cy - r * 0.3], fill=color)
        for dx in (-0.45, 0.45):
            d.line([cx + r * dx, cy - r * 1.0, cx + r * dx, cy - r * 0.55], fill=color, width=w)
        for row in (0.05, 0.5):
            for col in (-0.45, 0.0, 0.45):
                d.ellipse([cx + r * col - r * 0.1, cy + r * row - r * 0.1, cx + r * col + r * 0.1, cy + r * row + r * 0.1], fill=color)
    elif name == "pomodoro-weiter":  # Doppelpfeil vorwärts
        for dx in (-0.8, 0.0):
            d.line([(cx + r * dx, cy - r * 0.6), (cx + r * (dx + 0.6), cy), (cx + r * dx, cy + r * 0.6)], fill=color, width=int(w * 1.2), joint="curve")
    elif name == "nachtragen":  # Uhr mit Plus
        d.ellipse([cx - r * 0.9, cy - r * 0.9, cx + r * 0.7, cy + r * 0.7], outline=color, width=w)
        d.line([cx - r * 0.1, cy - r * 0.1, cx - r * 0.1, cy - r * 0.55], fill=color, width=w)
        d.line([cx - r * 0.1, cy - r * 0.1, cx + r * 0.2, cy + r * 0.1], fill=color, width=w)
        d.ellipse([cx + r * 0.25, cy + r * 0.25, cx + r * 1.05, cy + r * 1.05], fill=BG)
        d.line([cx + r * 0.4, cy + r * 0.65, cx + r * 0.9, cy + r * 0.65], fill=color, width=w)
        d.line([cx + r * 0.65, cy + r * 0.4, cx + r * 0.65, cy + r * 0.9], fill=color, width=w)
    elif name == "planen":  # Liste mit Kästchen
        for i, dy in enumerate((-0.6, 0.0, 0.6)):
            d.rounded_rectangle([cx - r * 0.9, cy + r * dy - r * 0.2, cx - r * 0.5, cy + r * dy + r * 0.2], radius=r * 0.06, outline=color, width=max(1, w // 2 + 1))
            d.line([cx - r * 0.3, cy + r * dy, cx + r * 0.9, cy + r * dy], fill=color, width=w)
    elif name == "abschluss":  # Kreis mit Haken
        d.ellipse([cx - r, cy - r, cx + r, cy + r], outline=color, width=w)
        d.line([(cx - r * 0.45, cy), (cx - r * 0.1, cy + r * 0.35), (cx + r * 0.5, cy - r * 0.35)], fill=color, width=w, joint="curve")
    elif name == "oeffnen":
        glyph("tagwerk", d, (cx, cy - r * 0.1), r * 0.85, color)
    elif name == "tagwerk":  # Sonne über dem Horizont, wie in der App
        d.pieslice([cx - r * 0.75, cy - r * 0.55, cx + r * 0.75, cy + r * 0.95], start=180, end=360, fill=color)
        for i in range(5):
            angle = math.radians(200 + i * 35)
            x1, y1 = cx + math.cos(angle) * r * 0.95, cy + r * 0.2 + math.sin(angle) * r * 0.95
            x2, y2 = cx + math.cos(angle) * r * 1.25, cy + r * 0.2 + math.sin(angle) * r * 1.25
            d.line([x1, y1, x2, y2], fill=color, width=w)
        d.line([cx - r * 1.1, cy + r * 0.25, cx + r * 1.1, cy + r * 0.25], fill=LIGHT, width=w)


ACTIONS = ["timer", "stopp", "pause", "musik", "weiter", "erfassen", "fokus", "erledigt", "naechste", "pomodoro",
           "aufgabe", "heute", "termin", "pomodoro-weiter", "nachtragen", "planen", "abschluss", "oeffnen"]


def key_image(name, size, path):
    image, d = canvas(size)
    full = size * S
    glyph(name, d, (full / 2, full * 0.40), full * 0.22, ACCENT)
    finish(image, size, path)


def list_icon(name, size, path):
    image, d = canvas(size, background=False)
    full = size * S
    glyph(name, d, (full / 2, full / 2), full * 0.36, LIGHT)
    finish(image, size, path)


def main():
    actions = os.path.join(ROOT, "actions")
    os.makedirs(actions, exist_ok=True)
    for name in ACTIONS:
        key_image(name, 72, os.path.join(actions, f"{name}.png"))
        key_image(name, 144, os.path.join(actions, f"{name}@2x.png"))
        list_icon(name, 20, os.path.join(actions, f"{name}-list.png"))
        list_icon(name, 40, os.path.join(actions, f"{name}-list@2x.png"))
    for size, suffix in ((28, ""), (56, "@2x")):
        list_icon("tagwerk", size, os.path.join(ROOT, f"category{suffix}.png"))
    for size, suffix in ((256, ""), (512, "@2x")):
        image, d = canvas(size)
        full = size * S
        glyph("tagwerk", d, (full / 2, full * 0.48), full * 0.3, ACCENT)
        finish(image, size, os.path.join(ROOT, f"plugin{suffix}.png"))


if __name__ == "__main__":
    main()
