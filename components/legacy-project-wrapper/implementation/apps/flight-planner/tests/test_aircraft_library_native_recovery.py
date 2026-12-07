"""Real rotated PDF text must survive native-only indexing without OCR/models."""
from io import BytesIO
import importlib
from pathlib import Path
import sys
import types
import unittest
from unittest.mock import patch
from pypdf import PdfReader, PdfWriter
from pypdf.generic import DictionaryObject, NameObject, DecodedStreamObject

PACKAGE = "owned_native_recovery"
package = types.ModuleType(PACKAGE)
package.__path__ = [str(Path(__file__).resolve().parents[1] / "backend/app/services/aircraft_library")]
sys.modules[PACKAGE] = package
pdf = importlib.import_module(PACKAGE + ".pdf")


def rotated_original():
    writer = PdfWriter()
    page = writer.add_blank_page(width=612, height=792)
    font = DictionaryObject({NameObject("/Type"): NameObject("/Font"),
        NameObject("/Subtype"): NameObject("/Type1"), NameObject("/BaseFont"): NameObject("/Helvetica")})
    page[NameObject("/Resources")] = DictionaryObject({NameObject("/Font"):
        DictionaryObject({NameObject("/F1"): writer._add_object(font)})})
    stream = DecodedStreamObject()
    stream.set_data(b"BT /F1 12 Tf 0 1 -1 0 300 100 Tm (Basic empty weight: 1000 lb; empty arm: -2 in) Tj ET")
    page[NameObject("/Contents")] = writer._add_object(stream)
    output = BytesIO()
    writer.write(output)
    return output.getvalue()


class NativeRecoveryTests(unittest.TestCase):
    def test_rotated_native_text_survives_without_ocr(self):
        data = rotated_original()
        page = PdfReader(BytesIO(data)).pages[0]
        self.assertFalse((page.extract_text(extraction_mode="layout") or "").strip())
        with patch.object(pdf, "ocr_page", side_effect=AssertionError("Forbidden OCR")):
            result = pdf.extract(data, ocr=False)
        self.assertEqual(result["status"], "indexed")
        self.assertEqual(result["pages"][0]["method"], "text")
        self.assertIn("Basic empty weight: 1000 lb", result["pages"][0]["text"])
        self.assertIn("empty arm: -2 in", result["pages"][0]["text"])

    def test_native_recovery_keeps_character_bounds(self):
        with patch.object(pdf, "MAX_PAGE_CHARACTERS", 10), \
             patch.object(pdf, "ocr_page", side_effect=AssertionError("Forbidden OCR")):
            result = pdf.extract(rotated_original(), ocr=False)
        self.assertEqual(result["status"], "partial")
        self.assertEqual(result["pages"][0]["method"], "missing")
        self.assertEqual(result["pages"][0]["text"], "")
        self.assertEqual(result["pages"][0]["error"], "Extraction text limit reached")


if __name__ == "__main__":
    unittest.main()
