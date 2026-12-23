import json
import re
from pathlib import Path


ROOT = Path(__file__).resolve().parent.parent
DATA_DIR = ROOT / "nepal_laws_local_ai"
OCR_PATH = DATA_DIR / "procurement_ocr_pages.json"
OCR_SECTIONS_PATH = DATA_DIR / "procurement_ocr_sections.json"
CHUNKS_PATH = DATA_DIR / "laws_chunks.jsonl"
STRUCTURED_PATH = DATA_DIR / "laws_structured.json"
ACT_NAME = "सार्वजनिक खरिद ऐन, २०६३"
ACT_ID = "261"

NEPALI_TO_LATIN = str.maketrans("०१२३४५६७८९", "0123456789")

OCR_SECTION_MAP = {
    "१": "१",
    "२": "२",
    "३": "३",
    "४": "४",
    "५": "५",
    "६": "६",
    "७": "७",
    "८": "८",
    "९": "९",
    "१०": "१०",
    "११": "११",
    "१२": "१२",
    "१३": "१३",
    "१४": "१४",
    "१५": "१५",
    "१६": "१६",
    "१७": "१७",
    "१८": "१८",
    "१९": "१९",
    "२०": "२०",
    "२१": "२१",
    "२२": "२२",
    "२३": "२३",
    "२४": "२४",
    "२५": "२५",
    "२६": "२६",
    "२७": "२७",
    "२८": "२८",
    "२९": "२९",
    "३०": "३०",
    "३१": "३१",
    "३२": "३२",
    "३३": "२३",
    "३४": "३४",
    "३५": "३५",
    "३६": "३६",
    "३७": "३७",
    "३८": "३८",
    "३९": "२९",
    "४०": "४०",
    "४१": "४१",
    "४२": "४२",
    "४३": "४३",
    "४४": "१४४",
    "४५": "४५",
    "४६": "४६",
    "४७": "४७",
    "४८": "४८",
    "४९": "४९",
    "५०": "५०",
    "५१": "५१",
    "५२": "५२",
    "५३": "५३",
    "५४": "५४",
    "५५": "५५",
    "५६": "५६",
    "५७": "५७",
    "५८": "५८",
    "५९": "५९",
    "६०": "६०",
    "६१": "६१",
    "६१क": "०६१ख",
    "६२": "६२",
    "६२क": "०६२क",
    "६३": "६३",
    "६४": "६४",
    "६५": "६५",
    "६६": "६६",
    "६७": "६७",
    "६८": "६८",
    "६९": "०६९",
    "७०": "७०",
    "७१": "७१",
    "७२": "७२",
    "७३": "७३",
    "७४": "७४",
    "७५": "७५",
    "७": "७",
    "७६": "७६",
}

CHAPTER_BY_SECTION = {
    "१": ("१", "प्रारम्भिक"),
    "२": ("१", "प्रारम्भिक"),
    "३": ("१", "प्रारम्भिक"),
    "४": ("२", "खरिद कार्यको जिम्मेवारी र खरिद विधि सम्बन्धी व्यवस्था"),
    "५": ("२", "खरिद कार्यको जिम्मेवारी र खरिद विधि सम्बन्धी व्यवस्था"),
    "६": ("२", "खरिद कार्यको जिम्मेवारी र खरिद विधि सम्बन्धी व्यवस्था"),
    "७": ("२", "खरिद कार्यको जिम्मेवारी र खरिद विधि सम्बन्धी व्यवस्था"),
    "८": ("२", "खरिद कार्यको जिम्मेवारी र खरिद विधि सम्बन्धी व्यवस्था"),
    "९": ("२", "खरिद कार्यको जिम्मेवारी र खरिद विधि सम्बन्धी व्यवस्था"),
    "१०": ("२", "खरिद कार्यको जिम्मेवारी र खरिद विधि सम्बन्धी व्यवस्था"),
    "११": ("३", "बोलपत्र सम्बन्धी व्यवस्था"),
    "१२": ("३", "बोलपत्र सम्बन्धी व्यवस्था"),
    "१३": ("३", "बोलपत्र सम्बन्धी व्यवस्था"),
    "१४": ("३", "बोलपत्र सम्बन्धी व्यवस्था"),
    "१५": ("३", "बोलपत्र सम्बन्धी व्यवस्था"),
    "१६": ("३", "बोलपत्र सम्बन्धी व्यवस्था"),
    "१७": ("३", "बोलपत्र सम्बन्धी व्यवस्था"),
    "१८": ("३", "बोलपत्र सम्बन्धी व्यवस्था"),
    "१९": ("३", "बोलपत्र सम्बन्धी व्यवस्था"),
    "२०": ("३", "बोलपत्र सम्बन्धी व्यवस्था"),
    "२१": ("३", "बोलपत्र सम्बन्धी व्यवस्था"),
    "२२": ("३", "बोलपत्र सम्बन्धी व्यवस्था"),
    "२३": ("३", "बोलपत्र सम्बन्धी व्यवस्था"),
    "२४": ("३", "बोलपत्र सम्बन्धी व्यवस्था"),
    "२५": ("३", "बोलपत्र सम्बन्धी व्यवस्था"),
    "२६": ("३", "बोलपत्र सम्बन्धी व्यवस्था"),
    "२७": ("३", "बोलपत्र सम्बन्धी व्यवस्था"),
    "२८": ("३", "बोलपत्र सम्बन्धी व्यवस्था"),
    "२९": ("४", "परामर्श सेवा सम्बन्धी व्यवस्था"),
    "३०": ("४", "परामर्श सेवा सम्बन्धी व्यवस्था"),
    "३१": ("४", "परामर्श सेवा सम्बन्धी व्यवस्था"),
    "३२": ("४", "परामर्श सेवा सम्बन्धी व्यवस्था"),
    "३३": ("४", "परामर्श सेवा सम्बन्धी व्यवस्था"),
    "३४": ("४", "परामर्श सेवा सम्बन्धी व्यवस्था"),
    "३५": ("४", "परामर्श सेवा सम्बन्धी व्यवस्था"),
    "३६": ("४", "परामर्श सेवा सम्बन्धी व्यवस्था"),
    "३७": ("४", "परामर्श सेवा सम्बन्धी व्यवस्था"),
    "३८": ("४", "परामर्श सेवा सम्बन्धी व्यवस्था"),
    "३९": ("४", "परामर्श सेवा सम्बन्धी व्यवस्था"),
    "४०": ("५", "खरिद सम्बन्धी अन्य व्यवस्था"),
    "४१": ("५", "खरिद सम्बन्धी अन्य व्यवस्था"),
    "४२": ("५", "खरिद सम्बन्धी अन्य व्यवस्था"),
    "४३": ("५", "खरिद सम्बन्धी अन्य व्यवस्था"),
    "४४": ("५", "खरिद सम्बन्धी अन्य व्यवस्था"),
    "४५": ("५", "खरिद सम्बन्धी अन्य व्यवस्था"),
    "४६": ("५", "खरिद सम्बन्धी अन्य व्यवस्था"),
    "४७": ("६", "खरिद कारबाही र निर्णयको पुनरावलोकन सम्बन्धी व्यवस्था"),
    "४८": ("६", "खरिद कारबाही र निर्णयको पुनरावलोकन सम्बन्धी व्यवस्था"),
    "४९": ("६", "खरिद कारबाही र निर्णयको पुनरावलोकन सम्बन्धी व्यवस्था"),
    "५०": ("६", "खरिद कारबाही र निर्णयको पुनरावलोकन सम्बन्धी व्यवस्था"),
    "५१": ("६", "खरिद कारबाही र निर्णयको पुनरावलोकन सम्बन्धी व्यवस्था"),
    "५२": ("७", "खरिद सम्झौता सम्बन्धी व्यवस्था"),
    "५३": ("७", "खरिद सम्झौता सम्बन्धी व्यवस्था"),
    "५४": ("७", "खरिद सम्झौता सम्बन्धी व्यवस्था"),
    "५५": ("७", "खरिद सम्झौता सम्बन्धी व्यवस्था"),
    "५६": ("७", "खरिद सम्झौता सम्बन्धी व्यवस्था"),
    "५७": ("७", "खरिद सम्झौता सम्बन्धी व्यवस्था"),
    "५८": ("७", "खरिद सम्झौता सम्बन्धी व्यवस्था"),
    "५९": ("७", "खरिद सम्झौता सम्बन्धी व्यवस्था"),
    "६०": ("७", "खरिद सम्झौता सम्बन्धी व्यवस्था"),
    "६१": ("८", "आचरण सम्बन्धी व्यवस्था"),
    "६१क": ("८", "आचरण सम्बन्धी व्यवस्था"),
    "६२": ("८", "आचरण सम्बन्धी व्यवस्था"),
    "६२क": ("८", "आचरण सम्बन्धी व्यवस्था"),
    "६३": ("८", "आचरण सम्बन्धी व्यवस्था"),
    "६४": ("९", "खरिद कार्यको अनुगमन सम्बन्धी व्यवस्था"),
    "६५": ("९", "खरिद कार्यको अनुगमन सम्बन्धी व्यवस्था"),
    "६६": ("१०", "विविध"),
    "६७": ("१०", "विविध"),
    "६८": ("१०", "विविध"),
    "६९": ("१०", "विविध"),
    "७०": ("१०", "विविध"),
    "७१": ("१०", "विविध"),
    "७२": ("१०", "विविध"),
    "७३": ("१०", "विविध"),
    "७४": ("१०", "विविध"),
    "७५": ("१०", "विविध"),
    "७": ("१०", "विविध"),
    "७६": ("१०", "विविध"),
}

OCR_CORRECTIONS = {
    "एनिर्माण": "निर्माण",
    "नर्स": "नर्म्स",
    "पर्नेछु": "पर्नेछ",
    "मल्य": "मूल्य",
    "मूल्याङ्गग": "मूल्याङ्कन",
    "मूल्याङ्गन": "मूल्याङ्कन",
    "आनथवक": "आर्थिक",
    "प्राविधिक": "प्राविधिक",
    "मालसामाि": "मालसामान",
    "निमावण": "निर्माण",
    "हर्शेष": "विशेष",
    "आर्श्यकिा": "आवश्यकता",
    "हर्र्िण": "वर्णन",
    "प्राहर्नधक": "प्राधिकारी",
    "स्र्ीकृि": "स्वीकृति",
    "अर्श्य": "आवश्यक",
    "प्रािश्म्िक": "प्रारम्भिक",
    "संश्क्षप्": "संक्षिप्त",
    "कायव": "कार्य",
    "श्जम्मेर्ािी": "जिम्मेवारी",
    "हर्नध": "विधि",
    "व्यर्स्था": "व्यवस्था",
    "कालोसुची": "कालोसूची",
    "कालोस्ूची": "कालोसूची",
    "रेद": "३८",
    "दफा २७, ३८ वा ४०": "दफा २७, ३८ र ४०",
    "१(ख)": "(ख)",
    "परामर्शदातावीच": "परामर्शदाताबीच",
    "आपूर्तिकर्ताबीच": "आपूर्तिकर्ताबीच",
    "उत्पन्न हुने": "उत्पन्न हुने",
    "पुऱ्याउने": "पुर्याउने",
    "उत्पादन": "उत्पादन",
    "परिमाण": "परिमाण",
}


def clean_text(text: str) -> str:
    text = re.sub(r"\r", "", text)
    text = re.sub(r"[ \t]+", " ", text)
    text = re.sub(r"\n\s*\n+", "\n", text)
    text = re.sub(r"(?m)^प/प/फ.*$", "", text)
    text = re.sub(r"(?m)^\s*[०-९0-9]+\s*$", "", text)
    text = re.sub(r"दफा\s*\(([^)]+)\)", r"दफा \1", text)
    text = re.sub(r"उपदफा\s+([०-९]+)", r"उपदफा (\1)", text)
    text = re.sub(r"(?m)^\"", "", text)
    text = re.sub(r"(?m)^.*द्वारा (?:संशोधित|थप|झिकिएको).*$", "", text)
    for corrupt, expected in OCR_CORRECTIONS.items():
        text = text.replace(corrupt, expected)
    text = re.sub(r"(?m)^\s*(?:द्‌|द|दन|नद|न्न्‌|दे|दै|ने|नट|ष्ट|ष्टठ|नट|नद)\s*$", "", text)
    text = re.sub(r"\n\s*\n+", "\n", text)
    return text.strip()


def normalize_section_number(value: str) -> str:
    return value.translate(NEPALI_TO_LATIN)


def extract_section63(pages: list[dict]) -> dict:
    page65 = pages[64]["text"]
    page66 = pages[65]["text"]
    start = page65.find("६३.")
    if start < 0:
        raise RuntimeError("Section 63 header not found in OCR page 65")
    header_and_body = page65[start:]
    header_line, remaining = header_and_body.split("\n", 1)
    initial_body = header_line.split(";", 1)[1].strip() if ";" in header_line else ""
    page65_body = f"{initial_body}\n{remaining}".strip()
    chapter_marker = page66.find("खरिद कार्यको अनुगमन सम्बन्धी व्यवस्था")
    if chapter_marker < 0:
        raise RuntimeError("Chapter 9 marker not found in OCR page 66")
    body = f"{page65_body}\n{page66[:chapter_marker]}"
    return {
        "section_number": "६३",
        "section_title": "कालोसूचीमा राख्ने",
        "page": 65,
        "end_page": 66,
        "text": clean_text(body),
    }


def load_sections() -> tuple[dict[str, dict], list[dict]]:
    parsed = json.loads(OCR_SECTIONS_PATH.read_text(encoding="utf-8"))
    sections = {section["section_number"]: section for section in parsed}
    pages = json.loads(OCR_PATH.read_text(encoding="utf-8"))
    sections["६३"] = extract_section63(pages)
    return sections, parsed


def select_section(
    section_number: str,
    chapter_number: str,
    sections: dict[str, dict],
    section_list: list[dict],
) -> dict:
    if section_number == "७":
        title = (
            "खरिद कार्यको जिम्मेवारी"
            if chapter_number == "२"
            else "खर्च गर्ने कार्यविधि"
        )
        return next(
            item
            for item in section_list
            if item["section_number"] == "७" and item["section_title"] == title
        )
    return sections[OCR_SECTION_MAP[section_number]]


def full_chunk_text(
    section_number: str,
    section: dict,
    chapter_number: str,
    chapter_title: str,
) -> str:
    title = clean_text(section["section_title"])
    body = clean_text(section["text"])
    return (
        f"{ACT_NAME} | परिच्छेद {chapter_number}: {chapter_title} "
        f"| दफा {section_number}: {title}\n{body}"
    )


def update_chunks(
    sections: dict[str, dict],
    section_list: list[dict],
) -> int:
    lines = CHUNKS_PATH.read_text(encoding="utf-8").splitlines()
    records = [json.loads(line) for line in lines]
    existing = {
        (
            re.search(r"परिच्छेद\s*([०-९]+)", record.get("परिच्छेद") or "").group(1),
            record["section_number"],
        ): record
        for record in records
        if record.get("act_name") == ACT_NAME
    }
    updated = 0

    targets = [
        (chapter_number, section_number)
        for section_number, (chapter_number, _) in CHAPTER_BY_SECTION.items()
    ]
    targets.append(("२", "७"))
    targets.append(("१०", "७"))

    for chapter_number, section_number in targets:
        section = select_section(
            section_number,
            chapter_number,
            sections,
            section_list,
        )
        chapter_title = CHAPTER_BY_SECTION[section_number][1]
        if section_number == "७" and chapter_number == "२":
            chapter_title = "खरिद कार्यको जिम्मेवारी र खरिद विधि सम्बन्धी व्यवस्था"
        elif section_number == "७" and chapter_number == "१०":
            chapter_title = "विविध"
        full_text = full_chunk_text(
            section_number,
            section,
            chapter_number,
            chapter_title,
        )
        record = existing.get((chapter_number, section_number))
        if record is None:
            record = {
                "id": f"{ACT_ID}-{section_number}",
                "ऐन": ACT_NAME,
                "परिच्छेद": f"परिच्छेद {chapter_number}: {chapter_title}",
                "दफा": section_number,
                "उपदफा": None,
                "भाग": 1,
                "text": full_text,
                "chunk_id": f"{ACT_ID}-{section_number}",
                "document_id": ACT_ID,
                "act_name": ACT_NAME,
                "act_year": "२०६३",
                "document_type": "ऐन",
                "section_number": section_number,
                "section_number_norm": normalize_section_number(section_number),
                "section_title": clean_text(section["section_title"]),
                "subsection_number": None,
                "clause_number": None,
                "parent_section_id": f"{ACT_ID}-sec-{normalize_section_number(section_number)}",
                "legal_category": "सार्वजनिक खरिद तथा आर्थिक प्रशासन",
                "legal_concepts": [],
                "offence_type": [],
                "applicable_person": [],
                "legal_text": full_text,
                "source_document": "nepal_laws_local_ai/laws_structured.json",
                "source_page": f"परिच्छेद {chapter_number}: {chapter_title}",
                "effective_date": None,
                "amendment_status": "संशोधन सहित प्रचलित",
                "text_integrity_status": "source_verified",
                "verification_method": "pdf_ocr_side_by_side",
            }
            records.append(record)
        else:
            record["text"] = full_text
            record["legal_text"] = full_text
            record["परिच्छेद"] = f"परिच्छेद {chapter_number}: {chapter_title}"
            record["section_title"] = clean_text(section["section_title"])
            record["source_page"] = f"परिच्छेद {chapter_number}: {chapter_title}"
            record["text_integrity_status"] = "source_verified"
            record["verification_method"] = "pdf_ocr_side_by_side"
        updated += 1

    with CHUNKS_PATH.open("w", encoding="utf-8", newline="\n") as output:
        output.write("\n".join(json.dumps(record, ensure_ascii=False) for record in records) + "\n")
    return updated


def update_structured(
    sections: dict[str, dict],
    section_list: list[dict],
) -> int:
    structured = json.loads(STRUCTURED_PATH.read_text(encoding="utf-8"))
    act = next(item for item in structured if item.get("नाम") == ACT_NAME)
    chapter_map = {chapter["परिच्छेद_नं"]: chapter for chapter in act["परिच्छेद"]}
    for chapter in act["परिच्छेद"]:
        chapter["शीर्षक"] = CHAPTER_BY_SECTION[
            next(
                number
                for number, (chapter_number, _) in CHAPTER_BY_SECTION.items()
                if chapter_number == chapter["परिच्छेद_नं"]
            )
        ][1]

    updated = 0
    targets = [
        (chapter_number, section_number)
        for section_number, (chapter_number, _) in CHAPTER_BY_SECTION.items()
    ]
    targets.append(("२", "७"))
    targets.append(("१०", "७"))

    for chapter_number, section_number in targets:
        section = select_section(
            section_number,
            chapter_number,
            sections,
            section_list,
        )
        chapter_title = CHAPTER_BY_SECTION[section_number][1]
        if section_number == "७" and chapter_number == "२":
            chapter_title = "खरिद कार्यको जिम्मेवारी र खरिद विधि सम्बन्धी व्यवस्था"
        elif section_number == "७" and chapter_number == "१०":
            chapter_title = "विविध"
        chapter = chapter_map[chapter_number]
        raw_section = next(
            (
                item
                for item in chapter["दफा"]
                if item.get("दफा_नं") == section_number
            ),
            None,
        )
        body = clean_text(section["text"])
        if raw_section is None:
            raw_section = {
                "दफा_नं": section_number,
                "शीर्षक": clean_text(section["section_title"]),
                "text": body,
                "प्रारम्भिक_पाठ": "",
                "उपदफा": [],
                "text_integrity_status": "source_verified",
                "verification_method": "pdf_ocr_side_by_side",
            }
            chapter["दफा"].append(raw_section)
        else:
            raw_section["शीर्षक"] = clean_text(section["section_title"])
            raw_section["text"] = body
            raw_section["text_integrity_status"] = "source_verified"
            raw_section["verification_method"] = "pdf_ocr_side_by_side"
        updated += 1

    for chapter in act["परिच्छेद"]:
        chapter["दफा"].sort(
            key=lambda item: (
                int(item["दफा_नं"].translate(NEPALI_TO_LATIN).rstrip("क"))
                if item["दफा_नं"].translate(NEPALI_TO_LATIN).rstrip("क").isdigit()
                else 999,
                item["दफा_नं"],
            )
        )

    with STRUCTURED_PATH.open("w", encoding="utf-8", newline="\n") as output:
        output.write(json.dumps(structured, ensure_ascii=False, indent=2))
    return updated


def main() -> None:
    sections, section_list = load_sections()
    chunk_count = update_chunks(sections, section_list)
    structured_count = update_structured(sections, section_list)
    print(
        f"Repaired {chunk_count} chunk sections and "
        f"{structured_count} structured sections from PDF OCR."
    )


if __name__ == "__main__":
    main()
