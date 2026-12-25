import hashlib
import json
import re
from pathlib import Path

import fitz

ROOT = Path(__file__).resolve().parents[1]
DATA_DIR = ROOT / "nepal_laws_local_ai"
OUTPUT = DATA_DIR / "project_pdf_chunks.jsonl"
REPORT = DATA_DIR / "project_pdf_ingestion_report.json"
SKIP_DIRS = {".git", "node_modules", "dist", "build", ".next"}
INGESTION_VERSION = 2


def legal_type(title: str) -> str:
    if "निर्देशिका" in title:
        return "निर्देशिका"
    if "नियमावली" in title:
        return "नियमावली"
    if "कार्यविधि" in title:
        return "कार्यविधि"
    if "संहिता" in title:
        return "संहिता"
    return "ऐन"


def has_suspected_legacy_font(text: str, title: str) -> bool:
    if not any("\u0900" <= char <= "\u097f" for char in title):
        return False
    letters = [char for char in text if char.isalpha()]
    if len(letters) < 120:
        return False
    devanagari = sum("\u0900" <= char <= "\u097f" for char in letters)
    latin = sum(("a" <= char.lower() <= "z") for char in letters)
    return devanagari / len(letters) < 0.15 and latin / len(letters) > 0.65


def write_atomic(path: Path, content: str):
    temporary = path.with_suffix(path.suffix + ".tmp")
    temporary.write_text(content, encoding="utf-8")
    temporary.replace(path)


def discover_pdfs():
    for path in ROOT.rglob("*.pdf"):
        if any(part in SKIP_DIRS for part in path.parts):
            continue
        yield path


def main():
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    primary_chunks_path = DATA_DIR / "laws_chunks.jsonl"
    known_titles = set()
    if primary_chunks_path.exists():
        for line in primary_chunks_path.read_text(encoding="utf-8").splitlines():
            if line.strip():
                item = json.loads(line)
                if item.get("act_name"):
                    known_titles.add(item["act_name"])
                elif item.get("ऐन"):
                    known_titles.add(item["ऐन"])
    existing = {}
    if OUTPUT.exists():
        for line in OUTPUT.read_text(encoding="utf-8").splitlines():
            if line.strip():
                item = json.loads(line)
                existing[item["id"]] = item

    previous_report = json.loads(REPORT.read_text(encoding="utf-8")) if REPORT.exists() else {}
    previous_files = {
        item.get("file"): item
        for item in previous_report.get("files", [])
        if item.get("file")
    }
    report = {
        "ingestion_version": INGESTION_VERSION,
        "built_at": __import__("datetime").datetime.now().astimezone().isoformat(),
        "files": [],
    }
    reused_files = 0
    for pdf in sorted(discover_pdfs()):
        relative = pdf.relative_to(ROOT).as_posix()
        digest = hashlib.sha256(pdf.read_bytes()).hexdigest()
        document_id = f"pdf-{digest[:16]}"
        title = pdf.stem.strip()
        if title in known_titles:
            report["files"].append({"file": relative, "sha256": digest, "title": title, "status": "already_indexed", "pages": 0, "chunks": 0, "reason": None})
            continue
        previous_entry = previous_files.get(relative)
        existing_document_chunks = [
            chunk for chunk in existing.values() if chunk.get("document_id") == document_id
        ]
        if (
            previous_report.get("ingestion_version") == INGESTION_VERSION
            and previous_entry
            and previous_entry.get("sha256") == digest
            and previous_entry.get("status") in {"verification_pending", "encoding_review_required"}
            and previous_entry.get("chunks") == len(existing_document_chunks)
        ):
            report["files"].append(previous_entry)
            reused_files += 1
            continue
        file_entry = {"file": relative, "sha256": digest, "title": title, "status": "extraction_failed", "pages": 0, "chunks": 0, "reason": None}
        try:
            doc = fitz.open(pdf)
            file_entry["pages"] = len(doc)
            new_count = 0
            encoding_suspected_chunks = 0
            for page_number, page in enumerate(doc, 1):
                text = re.sub(r"\s+", " ", page.get_text("text")).strip()
                if len(text) < 40:
                    continue
                encoding_suspected = has_suspected_legacy_font(text, title)
                chunk_id = f"{document_id}-p{page_number:04d}"
                if chunk_id in existing:
                    manually_verified = (
                        existing[chunk_id].get("text_integrity_status") == "source_verified"
                        and existing[chunk_id].get("verification_method")
                        == "admin_pdf_json_side_by_side"
                        and existing[chunk_id].get("retrieval_eligible") is True
                    )
                    if manually_verified:
                        new_count += 1
                        continue
                    existing[chunk_id]["retrieval_eligible"] = not encoding_suspected
                    existing[chunk_id]["text_integrity_status"] = (
                        "encoding_suspected_legacy_font"
                        if encoding_suspected
                        else existing[chunk_id].get("text_integrity_status", "extraction_pending_review")
                    )
                    if encoding_suspected:
                        encoding_suspected_chunks += 1
                    new_count += 1
                    continue
                existing[chunk_id] = {
                    "id": chunk_id,
                    "chunk_id": chunk_id,
                    "document_id": document_id,
                    "act_name": title,
                    "act_year": None,
                    "document_type": legal_type(title),
                    "section_number": None,
                    "section_number_norm": None,
                    "section_title": None,
                    "subsection_number": None,
                    "clause_number": None,
                    "parent_section_id": None,
                    "legal_category": "कानूनी दस्तावेज (दफा संरचना समीक्षा बाँकी)",
                    "legal_concepts": [],
                    "offence_type": [],
                    "applicable_person": [],
                    "text": text,
                    "legal_text": text,
                    "source_document": relative,
                    "source_page": page_number,
                    "effective_date": None,
                    "amendment_status": "प्रभावकारी मिति तथा संशोधन समीक्षा बाँकी",
                    "text_integrity_status": (
                        "encoding_suspected_legacy_font"
                        if encoding_suspected
                        else "extraction_pending_review"
                    ),
                    "verification_method": "local_pdf_text_extraction",
                    "verification_status": "verification_pending",
                    "retrieval_eligible": not encoding_suspected,
                }
                if encoding_suspected:
                    encoding_suspected_chunks += 1
                new_count += 1
            if new_count:
                file_entry["status"] = (
                    "encoding_review_required"
                    if encoding_suspected_chunks
                    else "verification_pending"
                )
                file_entry["chunks"] = new_count
                file_entry["encoding_suspected_chunks"] = encoding_suspected_chunks
                file_entry["reason"] = (
                    "धेरै Latin अक्षर र थोरै देवनागरी अक्षर भेटिए; मूल PDF सँग font mapping जाँच नभएसम्म यी chunks retrieval बाट रोकिएका छन्।"
                    if encoding_suspected_chunks
                    else "पृष्ठ पाठ निकालियो; दफा संरचना, OCR शुद्धता, आधिकारिक नाम र संशोधन अवस्था Admin समीक्षा बाँकी।"
                )
            else:
                file_entry["status"] = "extraction_failed"
                file_entry["reason"] = "४० अक्षरभन्दा बढी पाठ भएको पृष्ठ भेटिएन।"
        except Exception as exc:
            file_entry["reason"] = str(exc)
        report["files"].append(file_entry)

    ordered = sorted(existing.values(), key=lambda item: (item["document_id"], item.get("source_page", 0)))
    write_atomic(OUTPUT, "\n".join(json.dumps(item, ensure_ascii=False) for item in ordered) + ("\n" if ordered else ""))
    write_atomic(REPORT, json.dumps(report, ensure_ascii=False, indent=2) + "\n")
    pending_statuses = {"verification_pending", "encoding_review_required"}
    print(json.dumps({"files": len(report["files"]), "reused_files": reused_files, "pending_files": sum(x["status"] in pending_statuses for x in report["files"]), "encoding_review_files": sum(x["status"] == "encoding_review_required" for x in report["files"]), "failed_files": sum(x["status"] == "extraction_failed" for x in report["files"]), "indexed_page_chunks": len(existing), "report": str(REPORT.relative_to(ROOT))}, ensure_ascii=False))


if __name__ == "__main__":
    main()
