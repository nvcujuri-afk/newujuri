import json
import shutil
import subprocess
import sys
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


def backup(path: Path) -> None:
    if not path.exists():
        return
    stamp = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%S%fZ")
    backup_path = path.with_suffix(path.suffix + f".backup-{stamp}")
    backup_path.write_text(path.read_text(encoding="utf-8"), encoding="utf-8")


def main() -> int:
    if not VERIFICATIONS_PATH.exists():
        print("No legal text verification records found.")
        return 0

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
    approved = [record for record in records if record.get("status") == "verified"]
    pending = [record for record in records if record.get("status") == "verification_pending"]
    source_match_skipped = [
        record
        for record in approved
        if record.get("sourceMatch") is not True
        and record.get("appliedToKnowledgeBase") is False
    ]
    duplicate_ids = {
        chunk_id
        for chunk_id in {record.get("chunkId") for record in verified}
        if sum(record.get("chunkId") == chunk_id for record in verified) > 1
    }
    print(
        "Verification diagnostic: "
        f"total={len(records)}, approved={len(approved)}, pending={len(pending)}, "
        f"pending_corrections={len(verified)}, "
        f"source_match_skipped={len(source_match_skipped)}, "
        f"duplicate_chunk_ids={len(duplicate_ids)}"
    )
    if duplicate_ids:
        print("DUPLICATE: " + ", ".join(sorted(duplicate_ids)))
    for record in source_match_skipped:
        print(
            "SKIPPED: sourceMatch is not true for "
            f"{record.get('chunkId') or 'missing chunkId'}."
        )
    if not verified:
        print("No pending verified text corrections.")
        return 0

    by_chunk: dict[str, list[dict]] = {}
    for record in verified:
        chunk_id = str(record.get("chunkId") or "").strip()
        if not chunk_id:
            print("SKIPPED: Verification record has no chunkId.")
            continue
        by_chunk.setdefault(chunk_id, []).append(record)

    corrections: dict[str, dict] = {}
    for chunk_id, candidates in by_chunk.items():
        texts = {
            str(candidate.get("correctedText") or "").strip()
            for candidate in candidates
        }
        if len(texts) != 1:
            print(f"FAILED: Duplicate verification conflict for {chunk_id}.")
            continue
        corrections[chunk_id] = candidates[0]

    by_chunk = corrections
    chunk_lines = CHUNKS_PATH.read_text(encoding="utf-8").splitlines() if CHUNKS_PATH.exists() else []
    applied_chunks = 0
    matched_chunk_ids = set()
    matched_primary_ids = set()
    matched_pdf_ids = set()
    matched_structured_ids = set()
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
        matched_primary_ids.add(approval["chunkId"])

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
        matched_pdf_ids.add(approval["chunkId"])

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
                matched_structured_ids.add(approval["chunkId"])

    unmatched = set(by_chunk) - matched_chunk_ids
    for chunk_id in sorted(unmatched):
        print(f"SKIPPED: Verification ID does not match any knowledge-base chunk: {chunk_id}")
    if unmatched:
        print(f"Unmatched verification records: {len(unmatched)}")

    for path in (CHUNKS_PATH, PROJECT_PDF_CHUNKS_PATH, STRUCTURED_PATH):
        backup(path)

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

    if applied_chunks or applied_pdf_chunks or applied_sections:
        try:
            npx = shutil.which("npx") or shutil.which("npx.cmd")
            if not npx:
                raise OSError("npx executable not found")
            subprocess.run(
                [npx, "tsx", "scripts/rebuildLegalIndex.ts"],
                cwd=ROOT,
                check=True,
            )
        except (OSError, subprocess.CalledProcessError) as error:
            print(f"FAILED: legal_index.json rebuild failed: {error}")
            return 1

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
    print(
        f"Summary: primary_found={len(matched_primary_ids)}, "
        f"primary_applied={applied_chunks}, "
        f"supplemental_found={len(matched_pdf_ids)}, "
        f"supplemental_applied={applied_pdf_chunks}, "
        f"structured_found={len(matched_structured_ids)}, "
        f"structured_applied={applied_sections}, "
        f"unmatched={len(unmatched)}"
    )
    return 0 if not unmatched else 1


if __name__ == "__main__":
    sys.exit(main())
