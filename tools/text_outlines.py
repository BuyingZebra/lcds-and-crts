"""Text as vector outlines, for content: the screen draws shapes, not fonts.

    text_path(font_path, text, cap_height, x, baseline, align='left')
        -> (SVG path data, width): the glyphs' outlines, scaled so capitals are
           cap_height tall, kerned with the font's own pair kerning (GPOS 'kern').

Holes (the inside of A, R, O) come from the font's own contours: drawn with the
nonzero rule, as fonts are, they stay open."""
from fontTools.ttLib import TTFont
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen

_fonts = {}

def _font(path):
    if path not in _fonts:
        f = TTFont(path)
        _fonts[path] = (f, _kerning(f))
    return _fonts[path]

def _kerning(f):
    """Pair kerning from GPOS 'kern' lookups (pair adjustment, formats 1 and 2)."""
    pairs = {}
    if 'GPOS' not in f: return pairs
    gpos = f['GPOS'].table
    kern = {i for fr in gpos.FeatureList.FeatureRecord if fr.FeatureTag == 'kern' for i in fr.Feature.LookupListIndex}
    for i in kern:
        lookup = gpos.LookupList.Lookup[i]
        for st in lookup.SubTable:
            if lookup.LookupType == 9: st = st.ExtSubTable
            if getattr(st, 'LookupType', 2) != 2: continue
            firsts = st.Coverage.glyphs
            if st.Format == 1:
                for g1, ps in zip(firsts, st.PairSet):
                    for pv in ps.PairValueRecord:
                        v = getattr(pv.Value1, 'XAdvance', 0) or 0
                        if v: pairs.setdefault((g1, pv.SecondGlyph), v)
            elif st.Format == 2:
                c1, c2 = st.ClassDef1.classDefs, st.ClassDef2.classDefs
                for g1 in firsts:
                    row = st.Class1Record[c1.get(g1, 0)]
                    for g2 in f.getGlyphOrder():
                        v = getattr(row.Class2Record[c2.get(g2, 0)].Value1, 'XAdvance', 0) or 0
                        if v: pairs.setdefault((g1, g2), v)
    return pairs

def text_path(font_path, text, cap_height, x, baseline, align='left', tracking=0):
    f, kern = _font(font_path)
    cmap, gs, hmtx = f.getBestCmap(), f.getGlyphSet(), f['hmtx']
    scale = cap_height / f['OS/2'].sCapHeight
    names = [cmap[ord(c)] for c in text]
    advances = []
    for i, n in enumerate(names):
        a = hmtx[n][0] + (kern.get((n, names[i + 1]), 0) if i + 1 < len(names) else 0)
        advances.append(a + (tracking / scale if i + 1 < len(names) else 0))
    width = sum(advances) * scale
    x0 = x - width / 2 if align == 'center' else x - width if align == 'right' else x
    pen = SVGPathPen(gs, ntos=lambda v: f'{v:.2f}')
    pos = 0
    for n, a in zip(names, advances):
        gs[n].draw(TransformPen(pen, (scale, 0, 0, -scale, x0 + pos * scale, baseline)))
        pos += a
    return pen.getCommands(), width
