import re
from pathlib import Path


CORRUPTION_PATTERNS = {
    "replacement_character": re.compile(r"\ufffd"),
    "known_font_artifact": re.compile(
        r"(कायव|श्जम्मेर्|हर्नध|व्यर्स्था|हर्र्िण|प्राहर्नधक|स्र्ीकृि|अर्श्य|"
        r"प्रािश्म्िक|संश्क्षप्|मालसामाि|निमावण|हर्शेष|आर्श्यकिा|ियाि|"
        r"िहुिे|पिीक्षण|प्रहियामा|सहकिे|िानग|िहेको|िुरुन्ि|हुिेछ|"
        r"प्रािम्ि|हर्ििण|गिुव|पिेछ)"
    ),
}

FONT_CORRECTIONS = {
    "कायव": "कार्य",
    "श्जम्मेर्ािी": "जिम्मेवारी",
    "श्जम्मेर्ाि": "जिम्मेवारी",
    "हर्नध": "विधि",
    "व्यर्स्था": "व्यवस्था",
    "हर्र्िण": "वर्णन",
    "प्राहर्नधक": "प्राधिकारी",
    "स्र्ीकृि": "स्वीकृति",
    "अर्श्य": "आवश्यक",
    "प्रािश्म्िक": "प्रारम्भिक",
    "संश्क्षप् ि िाम ि प्रािम्ि": "संक्षिप्त नाम र प्रारम्भ",
    "संश्क्षप्": "संक्षिप्त",
    "ऐि": "ऐन",
    "िाम": "नाम",
    "िहेको": "रहेको",
    "िुरुन्ि": "तुरुन्त",
    "प्रािम्ि": "प्रारम्भ",
    "हुिेछ": "हुनेछ",
}


def apply_explicit_font_corrections(text: str) -> str:
    corrected = text
    for corrupt, expected in FONT_CORRECTIONS.items():
        corrected = corrected.replace(corrupt, expected)
    return corrected


def find_integrity_issues(text: str) -> list[str]:
    return [
        name
        for name, pattern in CORRUPTION_PATTERNS.items()
        if pattern.search(text)
    ]


def normalize_for_comparison(text: str) -> str:
    return re.sub(r"\s+", " ", text or "").strip()


def source_matches_json(pdf_text: str, json_text: str) -> bool:
    return normalize_for_comparison(apply_explicit_font_corrections(pdf_text)) == normalize_for_comparison(
        json_text
    )


def audit_jsonl(path: Path) -> list[dict]:
    issues = []
    for line_no, line in enumerate(path.read_text(encoding="utf-8").splitlines(), start=1):
        if not line.strip():
            continue
        try:
            import json

            record = json.loads(line)
        except Exception as exc:
            issues.append(
                {
                    "line": line_no,
                    "chunk_id": None,
                    "act_name": None,
                    "issues": ["invalid_json"],
                    "error": str(exc),
                }
            )
            continue

        text = record.get("legal_text") or record.get("text") or ""
        found = find_integrity_issues(text)
        if found:
            issues.append(
                {
                    "line": line_no,
                    "chunk_id": record.get("chunk_id") or record.get("id"),
                    "act_name": record.get("act_name") or record.get("ऐन"),
                    "section_number": record.get("section_number") or record.get("दफा"),
                    "issues": found,
                    "text_sample": text[:240],
                    "text": text,
                }
            )
    return issues
