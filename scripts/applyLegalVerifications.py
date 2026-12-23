import json
from datetime import datetime, timezone
from pathlib import Path


ROOT = Path(__file__).resolve().parent.parent
DATA_DIR = ROOT / "nepal_laws_local_ai"
CHUNKS_PATH = DATA_DIR / "laws_chunks.jsonl"
STRUCTURED_PATH = DATA_DIR / "laws_structured.json"
VERIFICATIONS_PATH = DATA_DIR / "legal_text_verifications.jsonl"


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
    chunk_lines = CHUNKS_PATH.read_text(encoding="utf-8").splitlines()
    applied_chunks = 0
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

    with CHUNKS_PATH.open("w", encoding="utf-8", newline="\n") as output:
        output.write("\n".join(chunk_lines) + "\n")

    structured = json.loads(STRUCTURED_PATH.read_text(encoding="utf-8"))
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

    with STRUCTURED_PATH.open("w", encoding="utf-8", newline="\n") as output:
        output.write(json.dumps(structured, ensure_ascii=False, indent=2))

    now = datetime.now(timezone.utc).isoformat()
    for record in verified:
        record["appliedToKnowledgeBase"] = True
        record["appliedAt"] = now
    with VERIFICATIONS_PATH.open("w", encoding="utf-8", newline="\n") as output:
        for record in records:
            output.write(json.dumps(record, ensure_ascii=False) + "\n")

    print(
        f"Applied {applied_chunks} chunk corrections and "
        f"{applied_sections} structured sections."
    )


if __name__ == "__main__":
    main()
