import json
from datetime import datetime, timezone
from pathlib import Path


ROOT = Path(__file__).resolve().parent.parent
DATA_DIR = ROOT / "nepal_laws_local_ai"
CHUNKS_PATH = DATA_DIR / "laws_chunks.jsonl"
STRUCTURED_PATH = DATA_DIR / "laws_structured.json"
PROJECT_PDF_CHUNKS_PATH = DATA_DIR / "project_pdf_chunks.jsonl"
PDF_INGESTION_REPORT_PATH = DATA_DIR / "project_pdf_ingestion_report.json"
VERIFICATIONS_PATH = DATA_DIR / "legal_text_verifications.jsonl"


def write_atomic(path: Path, content: str) -> None:
    temporary = path.with_suffix(path.suffix + ".tmp")
    temporary.write_text(content, encoding="utf-8")
    temporary.replace(path)


def main() -> None:
    if not VERIFICATIONS_PATH.exists():
        print("No legal text verification records found.")
        return

    records = [
        json.loads(line)
        for line in VERIFICATIONS_PATH.read_text(encoding="utf-8").splitlines()
        if line.strip()
    ]
    verified = [
        record
        for record in records
        if record.get("status") == "verified"
        and record.get("sourceMatch") is True
        and record.get("appliedToKnowledgeBase") is False
    ]
    if not verified:
        print("No pending verified text corrections.")
        return

    by_chunk = {record["chunkId"]: record for record in verified}
    chunk_lines = CHUNKS_PATH.read_text(encoding="utf-8").splitlines() if CHUNKS_PATH.exists() else []
    applied_chunks = 0
    matched_chunk_ids = set()
    for index, line in enumerate(chunk_lines):
        record = json.loads(line)
        approval = by_chunk.get(record.get("chunk_id"))
        if not approval:
            continue
        corrected = approval.get("correctedText", "").strip()
        if not corrected:
            raise RuntimeError(f"Missing corrected text for {approval['chunkId']}")
        record["text"] = corrected
        record["legal_text"] = corrected
        record["text_integrity_status"] = "source_verified"
        record["verification_method"] = "admin_pdf_json_side_by_side"
        record["verified_by"] = approval["reviewer"]
        record["verified_at"] = approval["createdAt"]
        chunk_lines[index] = json.dumps(record, ensure_ascii=False)
        applied_chunks += 1
        matched_chunk_ids.add(approval["chunkId"])

    pdf_chunk_lines = (
        PROJECT_PDF_CHUNKS_PATH.read_text(encoding="utf-8").splitlines()
        if PROJECT_PDF_CHUNKS_PATH.exists()
        else []
    )
    applied_pdf_chunks = 0
    for index, line in enumerate(pdf_chunk_lines):
        record = json.loads(line)
        approval = by_chunk.get(record.get("chunk_id"))
        if not approval:
            continue
        corrected = approval.get("correctedText", "").strip()
        if not corrected:
            raise RuntimeError(f"Missing corrected text for {approval['chunkId']}")
        record["text"] = corrected
        record["legal_text"] = corrected
        record["text_integrity_status"] = "source_verified"
        record["verification_method"] = "admin_pdf_json_side_by_side"
        record["verification_status"] = "verified"
        record["retrieval_eligible"] = True
        record["verified_by"] = approval["reviewer"]
        record["verified_at"] = approval["createdAt"]
        pdf_chunk_lines[index] = json.dumps(record, ensure_ascii=False)
        applied_pdf_chunks += 1
        matched_chunk_ids.add(approval["chunkId"])

    structured = json.loads(STRUCTURED_PATH.read_text(encoding="utf-8")) if STRUCTURED_PATH.exists() else []
    applied_sections = 0
    for act in structured:
        for chapter in act.get("परिच्छेद") or []:
            for section in chapter.get("दफा") or chapter.get("नियम") or []:
                section_number = section.get("दफा_नं") or section.get("नियम_नं")
                chunk_id = f"{act.get('id')}-{section_number}"
                approval = by_chunk.get(chunk_id)
                if not approval:
                    continue
                corrected = approval.get("correctedText", "").strip()
                section["text"] = corrected.split("\n", 1)[1] if "\n" in corrected else corrected
                section["text_integrity_status"] = "source_verified"
                section["verification_method"] = "admin_pdf_json_side_by_side"
                section["verified_by"] = approval["reviewer"]
                section["verified_at"] = approval["createdAt"]
                applied_sections += 1
                matched_chunk_ids.add(approval["chunkId"])

    unmatched = set(by_chunk) - matched_chunk_ids
    if unmatched:
        raise RuntimeError(f"Verification chunks not found in the knowledge base: {sorted(unmatched)}")

    if applied_chunks:
        write_atomic(CHUNKS_PATH, "\n".join(chunk_lines) + "\n")
    if applied_pdf_chunks:
        write_atomic(PROJECT_PDF_CHUNKS_PATH, "\n".join(pdf_chunk_lines) + "\n")
    if applied_sections:
        write_atomic(STRUCTURED_PATH, json.dumps(structured, ensure_ascii=False, indent=2) + "\n")
    if applied_pdf_chunks and PDF_INGESTION_REPORT_PATH.exists():
        pdf_report = json.loads(PDF_INGESTION_REPORT_PATH.read_text(encoding="utf-8"))
        all_pdf_chunks = [json.loads(line) for line in pdf_chunk_lines]
        for file_entry in pdf_report.get("files", []):
            document_id = f"pdf-{(file_entry.get('sha256') or '')[:16]}"
            matching_chunks = [
                chunk for chunk in all_pdf_chunks
                if chunk.get("document_id") == document_id
            ]
            if not matching_chunks:
                continue
            encoding_suspected = sum(
                chunk.get("text_integrity_status") == "encoding_suspected_legacy_font"
                or chunk.get("retrieval_eligible") is False
                for chunk in matching_chunks
            )
            file_entry["encoding_suspected_chunks"] = encoding_suspected
            if file_entry.get("status") == "encoding_review_required" and encoding_suspected == 0:
                file_entry["status"] = "verification_pending"
                file_entry["reason"] = (
                    "प्रमाणित पाठ corpus मा लागू भयो; दफा संरचना, आधिकारिक नाम र संशोधन अवस्था "
                    "Admin समीक्षा बाँकी।"
                )
        write_atomic(
            PDF_INGESTION_REPORT_PATH,
            json.dumps(pdf_report, ensure_ascii=False, indent=2) + "\n",
        )

    now = datetime.now(timezone.utc).isoformat()
    for record in verified:
        record["appliedToKnowledgeBase"] = True
        record["appliedAt"] = now
    write_atomic(
        VERIFICATIONS_PATH,
        "".join(json.dumps(record, ensure_ascii=False) + "\n" for record in records),
    )

    print(
        f"Applied {applied_chunks} primary chunk corrections, "
        f"{applied_pdf_chunks} supplemental PDF chunk corrections and "
        f"{applied_sections} structured sections."
    )


if __name__ == "__main__":
    main()
