"""Draws the letters the AI can write, in every size a screen may need: font.py out.bin characters"""
import json, sys
from PIL import Image, ImageDraw, ImageFont

FONT, WIDTHS = '/usr/share/fonts/truetype/dejavu/DejaVuSansMono.ttf', [6, 8, 10, 12, 14, 16, 18, 20, 24, 28, 32, 40, 48]
out, chars = sys.argv[1:]
with open(out, 'wb') as f:
    f.write(json.dumps({'chars': chars, 'widths': WIDTHS}).encode() + b'\n')
    for w in WIDTHS:
        font = ImageFont.truetype(FONT, w / 0.602)
        for c in chars:
            cell = Image.new('L', (w, 2 * w))
            if c == '▌': cell.paste(255, (0, 0, w // 2, 2 * w))
            else: ImageDraw.Draw(cell).text((0, round(1.5 * w)), c, 255, font, anchor='ls')
            f.write(cell.tobytes())
