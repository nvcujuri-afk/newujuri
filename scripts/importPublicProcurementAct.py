import json
import re
from pathlib import Path
import pymupdf
from legalTextIntegrity import apply_explicit_font_corrections, source_matches_json

ROOT = Path(__file__).resolve().parent.parent
PDF_PATH = ROOT / "सार्वजनिक खरिद ऐन, २०६३.pdf"
STRUCTURED_PATH = ROOT / "nepal_laws_local_ai" / "laws_structured.json"
CHUNKS_PATH = ROOT / "nepal_laws_local_ai" / "laws_chunks.jsonl"

ACT_NAME = "सार्वजनिक खरिद ऐन, २०६३"

NEPALI_DIGITS = str.maketrans("0123456789", "०१२३४५६७८९")


def to_nepali_digits(s: str) -> str:
    return s.translate(NEPALI_DIGITS)


def clean_page_text(raw: str, apply_corrections: bool = True) -> str:
    lines = raw.splitlines()
    cleaned = []
    for line in lines:
        s = line.strip()
        if not s:
            continue
        if s == "www.lawcommission.gov.np":
            continue
        if re.fullmatch(r"[0-9०-९]{1,3}", s):
            continue
        # Skip footnote markers at bottom of pages starting with special amendment symbols
        if re.match(r"^[]", s):
            continue
        cleaned.append(line.rstrip())
    text = "\n".join(cleaned)
    return apply_explicit_font_corrections(text) if apply_corrections else text


def parse_subsections(sec_body: str) -> list[dict]:
    # Split on (१), (२), etc. at start of line or after whitespace
    parts = re.split(r"(?:^|\n)\s*\(([०-९0-9]+[क-ह]*)\)\s*", sec_body)
    if len(parts) <= 1:
        return []
    subs = []
    for i in range(1, len(parts), 2):
        num = to_nepali_digits(parts[i].strip())
        txt = re.sub(r"\s+", " ", parts[i + 1]).strip() if i + 1 < len(parts) else ""
        if num and txt:
            subs.append({"नं": num, "text": txt})
    return subs


def main():
    doc = pymupdf.open(str(PDF_PATH))
    full_pages = [
        clean_page_text(page.get_text("text"), apply_corrections=False)
        for page in doc
    ]
    full_text = apply_explicit_font_corrections("\n".join(full_pages))

    # Find start of परिच्छेद–१
    ch1_match = re.search(r"परिच्छेद[–\-—\s]*१\b", full_text)
    if not ch1_match:
        raise RuntimeError("Could not locate परिच्छेद–१ in PDF")

    preamble_raw = full_text[: ch1_match.start()].strip()
    body_text = full_text[ch1_match.start() :].strip()

    # Split into chapters
    ch_pattern = re.compile(r"^परिच्छेद\s*[–\-—]?\s*([०-९0-9]+)\s*\n([^\n]+)", re.M)
    ch_matches = list(ch_pattern.finditer(body_text))
    if not ch_matches:
        raise RuntimeError("No chapters parsed from PDF")

    # Section header pattern: e.g., "१. संक्षिप्त नाम र प्रारम्भ :" or "१४. ..."
    sec_pattern = re.compile(
        r"^(?:[]\s*)?([०-९0-9]+[क-ह]*)\.\s+([^:\n]{2,120}?)\s*:\s*",
        re.M,
    )

    chapters = []
    total_sections = 0

    for idx, cm in enumerate(ch_matches):
        ch_num = to_nepali_digits(cm.group(1).strip())
        ch_title = cm.group(2).strip()
        ch_start = cm.end()
        ch_end = ch_matches[idx + 1].start() if idx + 1 < len(ch_matches) else len(body_text)
        ch_body = body_text[ch_start:ch_end].strip()

        sec_matches = list(sec_pattern.finditer(ch_body))
        sections = []
        for s_idx, sm in enumerate(sec_matches):
            sec_num = to_nepali_digits(sm.group(1).strip())
            sec_title = re.sub(r"\s+", " ", sm.group(2)).strip()
            s_start = sm.end()
            s_end = sec_matches[s_idx + 1].start() if s_idx + 1 < len(sec_matches) else len(ch_body)
            sec_body = ch_body[s_start:s_end].strip()
            sec_text_clean = re.sub(r"\n+", "\n", sec_body).strip()
            subs = parse_subsections(sec_body)

            if not source_matches_json(sec_body, sec_text_clean):
                raise RuntimeError(f"PDF/JSON text verification failed for section {sec_num}")

            sections.append(
                {
                    "दफा_नं": sec_num,
                    "शीर्षक": sec_title,
                    "text": sec_text_clean,
                    "प्रारम्भिक_पाठ": "",
                    "उपदफा": subs,
                }
            )
            total_sections += 1

        chapters.append(
            {
                "परिच्छेद_नं": ch_num,
                "शीर्षक": ch_title,
                "दफा": sections,
            }
        )

    print(f"Parsed {len(chapters)} chapters and {total_sections} sections from {ACT_NAME}")

    # Update laws_structured.json
    structured = json.loads(STRUCTURED_PATH.read_text(encoding="utf-8"))
    structured = [a for a in structured if a.get("नाम") != ACT_NAME]
    new_act_id = str(max((int(a["id"]) for a in structured if str(a.get("id", "")).isdigit()), default=0) + 1)

    new_act = {
        "id": new_act_id,
        "नाम": ACT_NAME,
        "प्रकार": "ऐन",
        "प्रस्तावना_तथा_अग्रपाठ": preamble_raw,
        "परिच्छेद": chapters,
        "द्रष्टव्य": "सार्वजनिक खरिद (दोस्रो संशोधन) ऐन, २०८३ सम्मको संशोधन समावेश",
    }
    structured.append(new_act)
    STRUCTURED_PATH.write_text(json.dumps(structured, ensure_ascii=False, indent=2), encoding="utf-8")

    # Update laws_chunks.jsonl (remove any previous chunks for this act, then append new ones)
    existing_lines = [
        line
        for line in CHUNKS_PATH.read_text(encoding="utf-8").splitlines()
        if line.strip() and json.loads(line).get("ऐन") != ACT_NAME
    ]

    new_chunks = []
    for ch in chapters:
        ch_label = f"परिच्छेद {ch['परिच्छेद_नं']}: {ch['शीर्षक']}"
        for sec in ch["दफा"]:
            sec_num = sec["दफा_नं"]
            sec_title = sec["शीर्षक"]
            chunk_id = f"{new_act_id}-{sec_num}"
            full_chunk_text = f"{ACT_NAME} | {ch_label} | दफा {sec_num}: {sec_title}\n{sec['text']}"
            new_chunks.append(
                json.dumps(
                    {
                        "id": chunk_id,
                        "ऐन": ACT_NAME,
                        "परिच्छेद": ch_label,
                        "दफा": sec_num,
                        "उपदफा": None,
                        "भाग": 1,
                        "text": full_chunk_text,
                    },
                    ensure_ascii=False,
                )
            )

    CHUNKS_PATH.write_text("\n".join(existing_lines + new_chunks) + "\n", encoding="utf-8")
    print(f"Wrote act id={new_act_id} with {len(new_chunks)} chunks to laws_structured.json & laws_chunks.jsonl")


if __name__ == "__main__":
    main()
