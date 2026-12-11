import os
import datetime as dt
import requests

SUPABASE_URL = os.environ["SUPABASE_URL"].rstrip("/")
SERVICE_KEY = os.environ["SUPABASE_SERVICE_ROLE_KEY"]
TODAY = dt.datetime.now(dt.timezone.utc).date()
HEADERS = {
    "apikey": SERVICE_KEY,
    "Authorization": f"Bearer {SERVICE_KEY}",
    "Content-Type": "application/json",
    "Prefer": "return=representation",
}

GRADES = ["Class 9", "Class 10", "Class 11", "Class 12"]
SUBJECTS = ["Mathematics", "Science", "Hindi", "English", "Social Science"]
TOPICS = [
    ("Study timetable kaise banayein", "हर विषय के लिए व्यावहारिक साप्ताहिक समय-सारणी बनाएँ। कठिन अध्यायों को छोटे भागों में बाँटें और प्रत्येक अध्ययन सत्र के बाद 5–10 मिनट का विश्राम रखें।", "प्रतिदिन के तीन प्रमुख कार्य लिखें। विद्यालय का गृहकार्य, दोहराई और अभ्यास के लिए अलग-अलग समय रखें। सप्ताह के अंत में प्रगति जाँचें और अगले सप्ताह की योजना उसी के अनुसार बनाएँ।"),
    ("Revision ko effective banane ke tareeqe", "केवल पुस्तक दोबारा पढ़ने के बजाय, विषय को पढ़ने के बाद पुस्तक बंद करें और उसे अपने शब्दों में समझाने का प्रयास करें। इससे वास्तविक समझ का पता चलता है।", "संक्षिप्त सार लिखें और फिर बिना देखे प्रश्न हल करें। जो बिंदु याद न आएँ, उन्हें चिह्नित करके अगली दोहराई में पहले पढ़ें।"),
    ("Practice questions se taiyari", "अभ्यास करते समय पहले अवधारणा समझें, फिर पाठ्यपुस्तक के उदाहरण और अध्याय के अंत के प्रश्न हल करें। गलत उत्तर को केवल काटें नहीं, बल्कि गलती का कारण भी लिखें।", "गलतियों के लिए अलग अभ्यास-पुस्तिका रखें। प्रत्येक गलती के सामने सही विधि और संबंधित विषय लिखें। कुछ दिन बाद वही प्रश्न दोबारा हल करके अपनी प्रगति जाँचें।"),
    ("Exam se pehle answer writing", "उत्तर स्पष्ट, संक्षिप्त और प्रश्न के अनुरूप लिखें। जहाँ आवश्यक हो, उपशीर्षक, चरण, सूत्र या नामांकित चित्र दें। केवल लंबा उत्तर लिखना अच्छे उत्तर की गारंटी नहीं है।", "अभ्यास प्रश्नपत्र निर्धारित समय में हल करें। अंत में वर्तनी, गणना, मात्रक और प्रश्न के सभी भागों के उत्तर की जाँच करें।"),
]
SUBJECT_TIPS = {
"Mathematics":"सूत्र याद करने के साथ उसका उपयोग भी समझें। प्रतिदिन कुछ प्रश्न स्वयं हल करें और गणना के चरण स्पष्ट लिखें।",
"Science":"परिभाषाओं, अवधारणाओं, चित्रों और प्रयोगों के उदाहरणों की साथ-साथ दोहराई करें। चित्र बनाते समय सभी नाम स्पष्ट लिखें।",
"Hindi":"गद्य, पद्य, व्याकरण और लेखन-अभ्यास के लिए अलग-अलग समय निर्धारित करें। उत्तर में प्रश्न से संबंधित बात और स्पष्ट भाषा रखें।",
"English":"अपठित गद्यांश, व्याकरण, शब्दावली और लेखन का नियमित अभ्यास करें। उत्तर लिखने के बाद वाक्य-रचना की जाँच करें।",
"Social Science":"इतिहास, भूगोल, नागरिक शास्त्र और अर्थशास्त्र के नोट्स अलग बनाएँ। तिथियों, प्रमुख शब्दों, मानचित्रों और कारण-परिणाम संबंधों की संक्षिप्त बिंदुओं में दोहराई करें।"
}
GRADE_TIPS = {
"Class 9":"अवधारणाओं और पाठ्यपुस्तक के अध्ययन पर मजबूत आधार बनाएँ। अपने नोट्स हर सप्ताह अद्यतन करें।",
"Class 10":"पाठ्यक्रम का मिलान विद्यालय या बोर्ड के वर्तमान शैक्षणिक सत्र से करें। नमूना प्रश्नपत्रों का उपयोग अभ्यास के लिए करें और परीक्षा का वास्तविक प्रारूप आधिकारिक सूचना से जाँचें।",
"Class 11":"नए विषयों की नियमित दोहराई करें और पढ़ाई लंबित न होने दें। प्रत्येक अध्याय के बाद छोटा अभ्यास-परीक्षण लें।",
"Class 12":"लंबी अवधि की दोहराई योजना बनाएँ, कमजोर विषयों को प्राथमिकता दें और समय-सीमा में अभ्यास करके उत्तर-लेखन बेहतर करें।"
}

def main():
    if not SUPABASE_URL.startswith("https://") or not SERVICE_KEY:
        raise RuntimeError("Missing Supabase credentials.")
    # 80 combinations: four grades x five subjects x four learning formats.
    index = (TODAY.toordinal() - dt.date(2026, 1, 1).toordinal()) % (len(GRADES)*len(SUBJECTS)*len(TOPICS))
    grade = GRADES[index // (len(SUBJECTS)*len(TOPICS))]
    remainder = index % (len(SUBJECTS)*len(TOPICS))
    subject = SUBJECTS[remainder // len(TOPICS)]
    topic, intro, method = TOPICS[remainder % len(TOPICS)]
    title = f"{grade} {subject}: {topic}"
    slug = f"{TODAY.isoformat()}-{grade.lower().replace(' ','-')}-{subject.lower().replace(' ','-')}-{remainder%len(TOPICS)+1}"
    grade_hi = {"Class 9": "कक्षा 9", "Class 10": "कक्षा 10", "Class 11": "कक्षा 11", "Class 12": "कक्षा 12"}[grade]
    subject_hi = {"Mathematics": "गणित", "Science": "विज्ञान", "Hindi": "हिंदी", "English": "अंग्रेज़ी", "Social Science": "सामाजिक विज्ञान"}[subject]
    excerpt = f"{grade_hi} के विद्यार्थियों के लिए {subject_hi} विषय में अध्ययन, अभ्यास और दोहराई की उपयोगी मार्गदर्शिका।"
    content = (
        f"{grade_hi} के विद्यार्थियों के लिए {subject_hi} विषय की अध्ययन मार्गदर्शिका\n\n"
        f"{intro}\n\n"
        f"विषय-विशेष सुझाव: {SUBJECT_TIPS[subject]}\n\n"
        f"कक्षा के अनुसार मार्गदर्शन: {GRADE_TIPS[grade]}\n\n"
        f"आज की कार्ययोजना: {method}\n\n"
        "महत्वपूर्ण: यह सामान्य अध्ययन-सहायता सामग्री है, आधिकारिक पाठ्यक्रम या परीक्षा अधिसूचना नहीं। अपने विद्यालय और बोर्ड के वर्तमान सत्र का पाठ्यक्रम, तिथियाँ और निर्देश आधिकारिक स्रोत से अवश्य जाँचें।"
    )
    url = f"{SUPABASE_URL}/rest/v1/school_articles"
    # Idempotency: if this date's article already exists, do not create a duplicate.
    check = requests.get(url, headers=HEADERS, params={"slug": f"eq.{slug}", "select":"id"}, timeout=25)
    check.raise_for_status()
    if check.json():
        print(f"Article already exists for {TODAY}; nothing to do.")
        return
    payload = {"slug":slug,"title":title,"excerpt":excerpt,"content":content,"grade":grade,"subject":subject,"status":"published","published_at":dt.datetime.now(dt.timezone.utc).isoformat()}
    response = requests.post(url, headers=HEADERS, json=payload, timeout=25)
    response.raise_for_status()
    print(f"Published school article: {title}")

if __name__ == "__main__":
    main()
