"""Optional Windows Excel PDF regression check for print.mjs (PyMuPDF)."""
from pathlib import Path

import pymupdf


def check(paper):
    expected = [i for i in range(155) if i % 3]
    total = dots = 0
    path = Path(__file__).resolve().parents[1] / "artifacts/tmp/pdfs"
    with pymupdf.open(path / f"{paper}.pdf") as document:
        assert len(document) == 3
        for page, count in zip(document, (40, 40, 23)):
            assert "###" not in page.get_text()
            keys = [w for w in page.get_text("words") if w[4].startswith("PJ-")]
            assert len(keys) == count
            # Each page starts with the repeated legend, then an image tile.
            # Match the tile against text baselines independently of Excel zoom.
            pitch = (keys[-1][1] - keys[0][1]) / (count - 1)
            tiles = [i["bbox"] for i in page.get_image_info()]
            x0, y0, x1, y1 = min(
                tiles,
                key=lambda box: abs(box[1] - keys[0][1]) + abs(box[3] - keys[-1][3]),
            )
            assert abs((y1 - y0) / count - pitch) < 0.15
            scale = 3
            pix = page.get_pixmap(matrix=pymupdf.Matrix(scale, scale))

            def orange(x, y):
                r, g, b = pix.pixel(x, y)
                return r > 200 and 60 < g < 110 and b < 55

            for j, word in enumerate(keys):
                i = expected[total]
                assert word[4] == f"PJ-{i + 1:04}"
                y = (j + 0.5) * (y1 - y0) / count + y0
                assert word[1] - 1 <= y <= word[3] + 1
                offset = (3, 8, 10, 6.5, None, 3, 6.5)[i % 7]
                cy = round(scale * y)
                if offset is None:
                    assert not any(orange(x, cy) for x in range(round(x0 * scale), round(x1 * scale)))
                else:
                    cx = round(scale * (x0 + (x1 - x0) * offset / 14))
                    assert any(
                        orange(x, line)
                        for x in range(cx - 3, cx + 4)
                        for line in range(cy - 3, cy + 4)
                    ), (paper, word[4], offset)
                    dots += 1
                total += 1
    assert total == len(expected)
    print(f"{paper}: {total} rows, {dots} matching markers, {total - dots} gaps")


for size in ("A4", "A3"):
    check(size)
