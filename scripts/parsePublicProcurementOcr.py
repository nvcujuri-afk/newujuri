import json
import re
from pathlib import Path


ROOT = Path(__file__).resolve().parent.parent
OCR_PATH = ROOT / "nepal_laws_local_ai" / "procurement_ocr_pages.json"
OUTPUT_PATH = ROOT / "nepal_laws_local_ai" / "procurement_ocr_sections.json"

NEPALI_DIGITS = str.maketrans("0123456789", "०१२३४५६७८९")
SECTION_PREFIX = (
    r"(?:[०-९]+)(?:क|ख|ग|घ|ङ|च|छ|ज|झ|ञ|ट|ठ|ड|ढ|ण|त|थ|द|ध|न|प|फ|ब|भ|म|य|र|ल|व|श|ष|स|ह)?"
)
SECTION_RE = re.compile(
    rf"^\s*({SECTION_PREFIX})\.\s+(.+?)\s*:\s*(.*)$",
    re.MULTILINE,
)
CHAPTER_RE = re.compile(
    r"^\s*परिच्छेद[-\s]*([०-९]+)\s*$",
    re.MULTILINE,
)


def clean_page_text(text: str) -> str:
    lines = []
    for line in text.splitlines():
        line = line.strip()
        if not line:
            continue
        if line.startswith("प/प/फ") or re.fullmatch(r"[०-९]+", line):
            continue
        if re.fullmatch(r"[०-९]+", line):
            continue
        if "द्वारा संशोधित" in line or "द्वारा थप" in line:
            continue
        lines.append(line)
    return "\n".join(lines)


def normalize_section_number(value: str) -> str:
    return value.translate(NEPALI_DIGITS)


def parse() -> list[dict]:
    pages = json.loads(OCR_PATH.read_text(encoding="utf-8"))
    sections = []
    current_chapter = None

    for page in pages:
        text = clean_page_text(page["text"])
        chapter_match = CHAPTER_RE.search(text)
        if chapter_match:
            chapter_number = normalize_section_number(chapter_match.group(1))
            title_line = text.splitlines()[chapter_match.end():]
            title = title_line[0].strip() if title_line else ""
            current_chapter = {
                "number": chapter_number,
                "title": title,
            }

        matches = list(SECTION_RE.finditer(text))
        for index, match in enumerate(matches):
            start = match.end()
            end = matches[index + 1].start() if index + 1 < len(matches) else len(text)
            body = text[start:end].strip()
            section_number = normalize_section_number(match.group(1))
            title = re.sub(r"\s+", " ", match.group(2)).strip()
            initial = match.group(3).strip()
            if initial:
                body = f"{initial}\n{body}"
            sections.append(
                {
                    "section_number": section_number,
                    "section_title": title,
                    "chapter_number": current_chapter["number"] if current_chapter else None,
                    "chapter_title": current_chapter["title"] if current_chapter else None,
                    "page": page["page"],
                    "text": body,
                }
            )

    merged = []
    for section in sections:
        if merged and merged[-1]["section_number"] == section["section_number"]:
            merged[-1]["text"] = f"{merged[-1]['text']}\n{section['text']}".strip()
            merged[-1]["end_page"] = section["page"]
        else:
            section["end_page"] = section["page"]
            merged.append(section)
    return merged


def main() -> None:
    sections = parse()
    OUTPUT_PATH.write_text(
        json.dumps(sections, ensure_ascii=False, indent=2),
        encoding="utf-8",
    )
    print(f"Parsed {len(sections)} sections")
    for section in sections:
        print(
            f"{section['section_number']}: {section['section_title']} "
            f"(pages {section['page']}-{section['end_page']})"
        )


if __name__ == "__main__":
    main()
