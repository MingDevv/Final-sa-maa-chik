from PIL import Image
import pillow_heif
from pypdf import PdfReader, PdfWriter

from fab import pdf


def test_merge_heic_png_pdf(tmp_path):
    pillow_heif.register_heif_opener()
    Image.new("RGB", (200, 300), "white").save(tmp_path / "1.heic")
    Image.new("RGBA", (200, 300), (255, 0, 0, 128)).save(tmp_path / "2.png")
    w = PdfWriter()
    w.add_blank_page(width=200, height=300)
    w.add_blank_page(width=200, height=300)
    with open(tmp_path / "3.pdf", "wb") as f:
        w.write(f)

    out = tmp_path / "out" / "sheet.pdf"
    pages = pdf.merge_to_pdf([tmp_path / "1.heic", tmp_path / "2.png", tmp_path / "3.pdf"], out)
    assert pages == 4
    assert len(PdfReader(str(out)).pages) == 4


def test_to_images_converts_heic_for_agy(tmp_path):
    pillow_heif.register_heif_opener()
    Image.new("RGB", (50, 50), "white").save(tmp_path / "1.heic")
    (tmp_path / "2.jpg").write_bytes(b"")
    Image.new("RGB", (50, 50), "white").save(tmp_path / "2.jpg")
    out = pdf.readable_copies([tmp_path / "1.heic", tmp_path / "2.jpg"], tmp_path / "img")
    assert [p.suffix for p in out] == [".jpg", ".jpg"]
    assert all(p.exists() for p in out)
