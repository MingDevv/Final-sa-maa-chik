"""Merge scans into one PDF (0 tokens) and make agy-readable copies."""
from __future__ import annotations

import io
from pathlib import Path
from typing import List

import img2pdf
import pillow_heif
from PIL import Image, ImageOps
from pypdf import PdfReader, PdfWriter

pillow_heif.register_heif_opener()


def _upright_rgb(im: Image.Image) -> Image.Image:
    """หมุนตาม EXIF (รูปมือถือที่ถ่ายแนวตั้งเก็บพิกเซลแนวนอน) แล้วแปลงเป็น RGB"""
    return ImageOps.exif_transpose(im).convert("RGB")


def _image_to_pdf_bytes(path: Path) -> bytes:
    with Image.open(path) as im:
        rgb = _upright_rgb(im)
        buf = io.BytesIO()
        rgb.save(buf, format="JPEG", quality=90)
    return img2pdf.convert(buf.getvalue())


def merge_to_pdf(files: List[Path], out: Path) -> int:
    writer = PdfWriter()
    for f in files:
        f = Path(f)
        data = f.read_bytes() if f.suffix.lower() == ".pdf" else _image_to_pdf_bytes(f)
        for page in PdfReader(io.BytesIO(data)).pages:
            writer.add_page(page)
    out = Path(out)
    out.parent.mkdir(parents=True, exist_ok=True)
    with open(out, "wb") as fh:
        writer.write(fh)
    return len(writer.pages)


def readable_copies(files: List[Path], out_dir: Path) -> List[Path]:
    """agy reads JPEG/PNG/PDF; convert HEIC (and anything else non-standard) to JPEG."""
    out_dir = Path(out_dir)
    out_dir.mkdir(parents=True, exist_ok=True)
    result = []
    for i, f in enumerate(files, 1):
        f = Path(f)
        if f.suffix.lower() == ".pdf":
            target = out_dir / f"{i:02d}.pdf"
            target.write_bytes(f.read_bytes())
        else:
            target = out_dir / f"{i:02d}.jpg"
            with Image.open(f) as im:
                _upright_rgb(im).save(target, format="JPEG", quality=90)
        result.append(target)
    return result
