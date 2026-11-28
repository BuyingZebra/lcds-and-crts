#!/usr/bin/env python3
"""Builds the vector test content for the processor screens.

    python3 tools/vector_test_cards.py

Writes, from DejaVu Sans Mono Bold (the bundled fonts/ copy's licence is beside it):
  content/test-card.svg               an awkward four-value test card: curves, arcs, thin
                                      strokes, holes, both fill rules, overlaps, small text
  content/test-star.svg               a Siemens star, turned by the app to show the crystal's response
  content/test-card-off-palette.svg   the same card breaking the rule on purpose: a fifth
                                      grey and a gradient, which the processor must refuse

Every colour on the cards is one of the four drive greys: 255, 170, 85, 0.
Text is converted to outlines here, so the cards need no font at run time.
"""
from pathlib import Path

from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen
from fontTools.ttLib import TTFont

APP = Path(__file__).resolve().parent.parent
FONT = TTFont('/usr/share/fonts/truetype/dejavu/DejaVuSansMono-Bold.ttf')
GLYPHS = FONT.getGlyphSet()
CMAP = FONT.getBestCmap()
UPM = FONT['head'].unitsPerEm


def glyph_path(ch, x=0.0, y=0.0, size=None):
    """Outline of one character as path data, y down. With size: in units where
    the em is `size` tall, placed with its baseline origin at (x, y)."""
    name = CMAP[ord(ch)]
    pen = SVGPathPen(GLYPHS)
    s = 1.0 if size is None else size / UPM
    GLYPHS[name].draw(TransformPen(pen, (s, 0, 0, -s, x, y)))
    return pen.getCommands(), GLYPHS[name].width * s


def text_path(text, x, y, size, spacing=0.0):
    d, pen_x = [], x
    for ch in text:
        if ch != ' ':
            commands, advance = glyph_path(ch, pen_x, y, size)
            d.append(commands)
        else:
            advance = GLYPHS[CMAP[ord(' ')]].width * size / UPM
        pen_x += advance + spacing
    return ' '.join(d), pen_x - x


# ---------------------------------------------------------------------------
# Glyph outlines for the counters (font units, y down from the baseline)
# ---------------------------------------------------------------------------

# ---------------------------------------------------------------------------
# Test cards: 470 x 430 units = the DMG-01's 47 x 43 mm panel at 0.1 mm per unit
# ---------------------------------------------------------------------------

W, H = 470, 430
WHITE, LIGHT, DARK, BLACK = '#ffffff', '#aaaaaa', '#555555', '#000000'

# The turning Siemens star (test-star.svg) sits in this circle; content/scenes.js
# STAR places it with the same numbers.
STAR_CX, STAR_CY, STAR_R = 362, 128, 92


def card(off_palette=False):
    e = []
    add = e.append
    title, _ = text_path('VECTOR TEST', 20, 46, 34)
    add(f'<path d="{title}" fill="{BLACK}"/>')
    sub, _ = text_path('4 DRIVE LEVELS · ANY SVG', 20, 68, 13)
    add(f'<path d="{sub}" fill="{DARK}"/>')

    # The four drive levels, labelled (and, off palette, a fifth grey)
    greys = [WHITE, LIGHT, DARK, BLACK] if not off_palette else [WHITE, LIGHT, '#777777', BLACK]
    for i, (fill, label) in enumerate(zip(greys, ['255', '170', '85' if not off_palette else '119', '0'])):
        x = 20 + i * 58
        add(f'<rect x="{x}" y="82" width="50" height="34" rx="5" fill="{fill}" stroke="{BLACK}" stroke-width="2"/>')
        t, tw = text_path(label, 0, 0, 13)
        t, _ = text_path(label, x + 25 - tw / 2, 134, 13)
        add(f'<path d="{t}" fill="{BLACK}"/>')

    # Space for the turning Siemens star
    add(f'<circle cx="{STAR_CX}" cy="{STAR_CY}" r="{STAR_R}" fill="none" stroke="{DARK}" stroke-width="3"/>')

    # Two pentagrams: nonzero (filled centre) and evenodd (hollow centre)
    star = 'M0 -60L35.3 48.5L-57.1 -18.5H57.1L-35.3 48.5Z'
    for x, rule in [(62, 'nonzero'), (176, 'evenodd')]:
        add(f'<path transform="translate({x} 196) scale(0.6)" d="{star}" fill="{DARK}" fill-rule="{rule}"/>')
        t, tw = text_path(rule.upper(), 0, 0, 11)
        t, _ = text_path(rule.upper(), x - tw / 2, 244, 11)
        add(f'<path d="{t}" fill="{BLACK}"/>')

    # Rings: stroke widths 0.1, 0.2, 0.4 and 0.8 mm
    for r, w, c in [(14, 1, BLACK), (26, 2, DARK), (38, 4, BLACK), (50, 8, DARK)]:
        add(f'<circle cx="72" cy="330" r="{r}" fill="none" stroke="{c}" stroke-width="{w}"/>')

    # A donut (a hole by evenodd), with a rotated square drawn over it: drawing order
    donut_fill = LIGHT if not off_palette else 'url(#fade)'
    if off_palette:
        add('<defs><linearGradient id="fade"><stop offset="0" stop-color="#fff"/><stop offset="1" stop-color="#000"/></linearGradient></defs>')
    add(f'<path d="M205 274a54 54 0 1 0 0.01 0ZM205 302a26 26 0 1 0 0.01 0Z" fill="{donut_fill}" fill-rule="evenodd" stroke="{BLACK}" stroke-width="3"/>')
    add(f'<rect x="-20" y="-20" width="40" height="40" transform="translate(244 370) rotate(30)" fill="{DARK}" stroke="{BLACK}" stroke-width="2" stroke-linejoin="round"/>')

    # A cubic and a quadratic curve, round caps; a sharp zigzag with miter joins
    add(f'<path d="M296 262C330 232 360 300 392 262S432 230 452 262" fill="none" stroke="{BLACK}" stroke-width="5" stroke-linecap="round"/>')
    add(f'<path d="M296 300Q314 288 332 300T368 300" fill="none" stroke="{DARK}" stroke-width="3"/>')
    add(f'<polyline points="380,312 392,290 404,312 416,290 428,312 440,290 452,312" fill="none" stroke="{BLACK}" stroke-width="3" stroke-linejoin="miter"/>')

    # Hairlines: 0.05, 0.1 and 0.2 mm
    for i, w in enumerate([0.5, 1, 2]):
        y = 336 + i * 12
        add(f'<line x1="296" y1="{y}" x2="452" y2="{y}" stroke="{BLACK}" stroke-width="{w}"/>')

    # Small text: 1.2 mm em
    t, _ = text_path('THE QUICK BROWN FOX 0123', 296, 392, 12)
    add(f'<path d="{t}" fill="{BLACK}"/>')
    t, _ = text_path('LCDS AND CRTS', 296, 412, 12)
    add(f'<path d="{t}" fill="{DARK}"/>')

    return (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {W} {H}" width="{W}" height="{H}">\n'
            + '\n'.join(e) + '\n</svg>\n')


def siemens_star(spokes=24, r=118):
    """A star filling a 240-unit box; content/scenes.js scales it into the card's circle."""
    import math
    d = []
    for i in range(spokes):
        a0 = 2 * math.pi * i / spokes
        a1 = 2 * math.pi * (i + 0.5) / spokes
        d.append(f'M0 0L{r * math.cos(a0):.3f} {r * math.sin(a0):.3f}A{r} {r} 0 0 1 {r * math.cos(a1):.3f} {r * math.sin(a1):.3f}Z')
    return (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="-120 -120 240 240" width="240" height="240">\n'
            f'<path d="{"".join(d)}" fill="{BLACK}"/>\n'
            f'<circle r="10" fill="{WHITE}" stroke="{BLACK}" stroke-width="2"/>\n</svg>\n')


if __name__ == '__main__':
    (APP / 'content' / 'test-card.svg').write_text(card())
    (APP / 'content' / 'test-card-off-palette.svg').write_text(card(off_palette=True))
    (APP / 'content' / 'test-star.svg').write_text(siemens_star())
    print('wrote content/test-card.svg, test-card-off-palette.svg, test-star.svg')
