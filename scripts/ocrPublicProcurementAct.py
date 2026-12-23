import json
import subprocess
from pathlib import Path

import pymupdf


ROOT = Path(__file__).resolve().parent.parent
PDF_PATH = ROOT / "सार्वजनिक खरिद ऐन, २०६३.pdf"
OUTPUT_PATH = ROOT / "nepal_laws_local_ai" / "procurement_ocr_pages.json"
TESSERACT_PATH = Path(r"C:\Program Files\Tesseract-OCR\tesseract.exe")
TESSDATA_PATH = Path(
    r"C:\Users\acer\.copilot\session-state\cf294f5d-e765-43e1-82ff-aab83a51f119\files"
)


def ocr_page(page: pymupdf.Page, page_number: int) -> str:
    pixmap = page.get_pixmap(matrix=pymupdf.Matrix(3, 3), alpha=False)
    image_path = OUTPUT_PATH.parent / f".procurement-page-{page_number}.png"
    pixmap.save(str(image_path))
    try:
        result = subprocess.run(
            [
                str(TESSERACT_PATH),
                str(image_path),
                "stdout",
                "--tessdata-dir",
                str(TESSDATA_PATH),
                "-l",
                "nep",
                "--psm",
                "6",
            ],
            check=True,
            capture_output=True,
        )
        return result.stdout.decode("utf-8", errors="replace").strip()
    finally:
        image_path.unlink(missing_ok=True)


def main() -> None:
    document = pymupdf.open(str(PDF_PATH))
    pages = []
    for index, page in enumerate(document, start=1):
        text = ocr_page(page, index)
        pages.append({"page": index, "text": text})
        print(f"OCR page {index}/{len(document)}")

    OUTPUT_PATH.write_text(
        json.dumps(pages, ensure_ascii=False, indent=2),
        encoding="utf-8",
    )
    print(f"Wrote OCR pages to {OUTPUT_PATH}")


if __name__ == "__main__":
    main()
