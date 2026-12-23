import argparse
import json
from datetime import datetime, timezone
from pathlib import Path

from legalTextIntegrity import audit_jsonl, find_integrity_issues


ROOT = Path(__file__).resolve().parent.parent
DATA_DIR = ROOT / "nepal_laws_local_ai"
CHUNKS_PATH = DATA_DIR / "laws_chunks.jsonl"
STRUCTURED_PATH = DATA_DIR / "laws_structured.json"
REPORT_PATH = DATA_DIR / "legal_text_integrity_audit.json"


def audit_structured(path: Path) -> list[dict]:
    issues = []
    structured = json.loads(path.read_text(encoding="utf-8"))
    for act in structured:
        act_name = act.get("नाम") or ""
        for chapter in act.get("परिच्छेद") or []:
            chapter_title = chapter.get("शीर्षक") or ""
            for section in chapter.get("दफा") or chapter.get("नियम") or []:
                text = section.get("text") or ""
                found = find_integrity_issues(text)
                if found:
                    issues.append(
                        {
                            "act_name": act_name,
                            "chapter": chapter_title,
                            "section_number": section.get("दफा_नं") or section.get("नियम_नं"),
                            "issues": found,
                            "text_sample": text[:240],
                            "text": text,
                        }
                    )
    return issues


def main() -> None:
    parser = argparse.ArgumentParser(
        description="Audit legal JSON text integrity without LLM correction"
    )
    parser.add_argument(
        "--output",
        type=Path,
        default=REPORT_PATH,
        help="Audit report path",
    )
    args = parser.parse_args()

    chunk_issues = audit_jsonl(CHUNKS_PATH)
    structured_issues = audit_structured(STRUCTURED_PATH)
    report = {
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "status": "requires_review" if chunk_issues or structured_issues else "passed",
        "chunks": {
            "path": str(CHUNKS_PATH),
            "issue_count": len(chunk_issues),
            "issues": chunk_issues,
        },
        "structured": {
            "path": str(STRUCTURED_PATH),
            "issue_count": len(structured_issues),
            "issues": structured_issues,
        },
        "rules": {
            "llm_correction": False,
            "verification_required": True,
            "source_match_required": True,
        },
    }

    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(
        json.dumps(report, ensure_ascii=False, indent=2),
        encoding="utf-8",
    )
    print(
        f"Text integrity audit: {len(chunk_issues)} chunk issues, "
        f"{len(structured_issues)} structured issues"
    )


if __name__ == "__main__":
    main()
