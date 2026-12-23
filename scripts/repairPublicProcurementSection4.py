import json
from pathlib import Path


ROOT = Path(__file__).resolve().parent.parent
DATA_DIR = ROOT / "nepal_laws_local_ai"
CHUNKS_PATH = DATA_DIR / "laws_chunks.jsonl"
STRUCTURED_PATH = DATA_DIR / "laws_structured.json"
ACT_NAME = "सार्वजनिक खरिद ऐन, २०६३"

SECTION_TITLE = "मालसामान, निर्माण कार्य र सेवाको विवरण तयार गर्नु पर्ने"
SECTION_TEXT = """सार्वजनिक खरिद ऐन, २०६३ | परिच्छेद २: खरिद कार्यको जिम्मेवारी र खरिद विधि सम्बन्धी व्यवस्था | दफा ४: मालसामान, निर्माण कार्य र सेवाको विवरण तयार गर्नु पर्ने
(१) सार्वजनिक निकायले मालसामान, निर्माण कार्य वा सेवा खरिद गर्नु अघि त्यस सम्बन्धी स्पेसिफिकेशन, योजना, नक्शा, डिजाइन, विशेष आवश्यकता वा अन्य विवरणहरु तयार गर्नु पर्नेछ।
(२) उपदफा (१) बमोजिमको विवरण तयार गर्दा त्यस्ता मालसामान, निर्माण कार्य वा सेवाको सम्बद्ध वस्तुगत प्राविधिक तथा गुणस्तरजन्य विशेषता र कामको आधारमा तयार गर्नु पर्नेछ।
(३) उपदफा (१) र (२) बमोजिम विवरण तयार गर्दा मालसामान, निर्माण कार्य वा सेवाको विशेषताहरु स्पष्टरुपमा बुझिने गरी उल्लेख गर्ने अर्को कुनै उपाय नभएको अवस्थामा बाहेक कुनै खास ब्राण्ड, टेडमार्क, नाम, पेटेण्ट, डिजाइन, प्रकार, उत्पत्ति वा उत्पादकको नाम उल्लेख गर्न सकिने छैन।
तर त्यसरी उल्लेख नगरी नहुने अवस्थामा कुनै खास ब्राण्ड, टेडमार्क, नाम, पेटेण्ट, डिजाइन, प्रकार, उत्पत्ति वा उत्पादकको नाम उल्लेख गरी "सो सरह" भन्ने शब्दहरु उल्लेख गर्न सकिनेछ।
(४) बोलपत्र वा पूर्व योग्यता सम्बन्धी कागजातमा मालसामान वा निर्माण कार्य वा अन्य सेवाको प्राविधिक वा गुणस्तरजन्य विशेषताहरुको विवरण र परीक्षण (टेस्टिङ), मार्किङ्ग, प्याकेजिङ्ग, लेबलिङ्ग वा पुष्टीकरणको प्रमाणपत्र (कनफरमिटी सर्टिफिकेट) सम्बन्धी आधार वा सङ्केत वा शब्दावली उल्लेख गर्दा त्यस्तो मालसामान वा निर्माण कार्य वा अन्य सेवाको कामसँग असम्बद्ध हुने योग्य बोलपत्रदातालाई खरिद प्रक्रियामा सहभागी हुन कुनै किसिमले बाधा पुऱ्याउने वा औचित्य बिना प्रतिस्पर्धालाई सीमित गर्ने गरी विवरण, आधार, सङ्केत वा शब्दावली उल्लेख गर्न सकिने छैन।
४क. पूर्वतयारी गर्नु पर्ने : (१) सार्वजनिक निकायले खरिदको लागि आवश्यक बजेट व्यवस्था नभई खरिद कारबाही सुरु गर्नु हुँदैन।
(२) उपदफा (१) मा जुनसुकै कुरा लेखिएको भए तापनि बहुवर्षीय सम्झौताबमोजिम गरिने खरिदको हकमा पहिलो वर्षको लागि आवश्यक बजेट व्यवस्था भई अन्य वर्षको लागि स्रोत सुनिश्चित भएपछि खरिद कारबाही सुरु गर्न सकिनेछ।
(३) सार्वजनिक निकायले देहायबमोजिम नभई बोलपत्र आह्वान गर्न हुँदैन :-
(क) निर्माण स्थलको व्यवस्था,
(ख) निर्माण स्थलबाट हटाउनु पर्ने रुख बिरुवा लगायतका संरचना हटाउने सुनिश्चितता,
(ग) मुआब्जा वा क्षतिपूर्ति वितरण गर्नु पर्नेमा सोको लागि बजेटको सुनिश्चितता, र
(घ) प्रचलित कानूनबमोजिम गर्नु पर्ने वातावरणीय अध्ययन प्रतिवेदन स्वीकृत।"""


def main() -> None:
    chunk_lines = CHUNKS_PATH.read_text(encoding="utf-8").splitlines()
    for index, line in enumerate(chunk_lines):
        record = json.loads(line)
        if record.get("act_name") != ACT_NAME or record.get("section_number") != "४":
            continue
        record["text"] = SECTION_TEXT
        record["legal_text"] = SECTION_TEXT
        record["परिच्छेद"] = "परिच्छेद २: खरिद कार्यको जिम्मेवारी र खरिद विधि सम्बन्धी व्यवस्था"
        record["section_title"] = SECTION_TITLE
        record["source_page"] = "परिच्छेद २: खरिद कार्यको जिम्मेवारी र खरिद विधि सम्बन्धी व्यवस्था"
        record["text_integrity_status"] = "source_verified"
        record["verification_method"] = "pdf_ocr_side_by_side"
        chunk_lines[index] = json.dumps(record, ensure_ascii=False)
        break
    else:
        raise RuntimeError("Public procurement section 4 chunk not found")

    with CHUNKS_PATH.open("w", encoding="utf-8", newline="\n") as output:
        output.write("\n".join(chunk_lines) + "\n")

    structured = json.loads(STRUCTURED_PATH.read_text(encoding="utf-8"))
    for act in structured:
        if act.get("नाम") != ACT_NAME:
            continue
        for chapter in act.get("परिच्छेद") or []:
            if chapter.get("परिच्छेद_नं") == "२":
                chapter["शीर्षक"] = "खरिद कार्यको जिम्मेवारी र खरिद विधि सम्बन्धी व्यवस्था"
            for section in chapter.get("दफा") or chapter.get("नियम") or []:
                if section.get("दफा_नं") == "४":
                    section["शीर्षक"] = SECTION_TITLE
                    section["text"] = SECTION_TEXT.split("\n", 1)[1]
                    section["text_integrity_status"] = "source_verified"
                    section["verification_method"] = "pdf_ocr_side_by_side"
                    break
        break

    with STRUCTURED_PATH.open("w", encoding="utf-8", newline="\n") as output:
        output.write(json.dumps(structured, ensure_ascii=False, indent=2))

    print("Repaired and source-verified public procurement section 4.")


if __name__ == "__main__":
    main()
