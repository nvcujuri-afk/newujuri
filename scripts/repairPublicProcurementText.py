import json
from pathlib import Path

from legalTextIntegrity import apply_explicit_font_corrections, find_integrity_issues


ROOT = Path(__file__).resolve().parent.parent
DATA_DIR = ROOT / "nepal_laws_local_ai"
CHUNKS_PATH = DATA_DIR / "laws_chunks.jsonl"
STRUCTURED_PATH = DATA_DIR / "laws_structured.json"
ACT_NAME = "सार्वजनिक खरिद ऐन, २०६३"


def main() -> None:
    chunk_lines = CHUNKS_PATH.read_text(encoding="utf-8").splitlines()
    repaired_chunks = 0
    for index, line in enumerate(chunk_lines):
        if not line.strip():
            continue
        record = json.loads(line)
        if record.get("act_name") != ACT_NAME:
            continue
        changed = False
        for field in ("text", "legal_text"):
            value = record.get(field)
            if isinstance(value, str):
                corrected = apply_explicit_font_corrections(value)
                if corrected != value:
                    record[field] = corrected
                    changed = True
        if changed:
            repaired_chunks += 1
            chunk_lines[index] = json.dumps(record, ensure_ascii=False)

    with CHUNKS_PATH.open("w", encoding="utf-8", newline="\n") as output:
        output.write("\n".join(chunk_lines) + "\n")

    structured = json.loads(STRUCTURED_PATH.read_text(encoding="utf-8"))
    repaired_sections = 0
    for act in structured:
        if act.get("नाम") != ACT_NAME:
            continue
        for chapter in act.get("परिच्छेद") or []:
            for section in chapter.get("दफा") or chapter.get("नियम") or []:
                text = section.get("text")
                if isinstance(text, str):
                    corrected = apply_explicit_font_corrections(text)
                    if corrected != text:
                        section["text"] = corrected
                        repaired_sections += 1

    with STRUCTURED_PATH.open("w", encoding="utf-8", newline="\n") as output:
        output.write(json.dumps(structured, ensure_ascii=False, indent=2))

    remaining = []
    for line in CHUNKS_PATH.read_text(encoding="utf-8").splitlines():
        record = json.loads(line)
        if record.get("act_name") == ACT_NAME:
            issues = find_integrity_issues(record.get("legal_text") or record.get("text") or "")
            if issues:
                remaining.append(record.get("chunk_id"))

    if remaining:
        raise RuntimeError(f"Explicit font correction incomplete for chunks: {remaining}")

    print(
        f"Repaired {repaired_chunks} chunks and {repaired_sections} structured sections "
        "with explicit font mapping."
    )


if __name__ == "__main__":
    main()
