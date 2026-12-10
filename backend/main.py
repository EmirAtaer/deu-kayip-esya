from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel

app = FastAPI(title="DEÜ Kayıp-Buluntu Sistemi")

# HTML sayfasının API ile konuşabilmesi için CORS izni
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)

# Geçici hafıza (Sonra PostgreSQL'e bağlanacak)
lost_reports = []
found_items = []
matches = []

class ItemRequest(BaseModel):
    title: str
    category: str   # Örn: Kulaklık, Cüzdan, Kart
    location: str   # Örn: İİBF, Kütüphane, Yemekhane
    color: str      # Örn: Siyah, Beyaz, Mavi
    owner_or_desk: str

def calculate_score(lost: dict, found: dict) -> int:
    if lost["category"] != found["category"]:
        return 0
    score = 40
    if lost["location"] == found["location"]:
        score += 30
    if lost["color"] == found["color"]:
        score += 30
    return score

@app.post("/lost-reports")
def create_lost_report(item: ItemRequest):
    record = {"id": len(lost_reports) + 1, **item.dict(), "status": "OPEN"}
    lost_reports.append(record)
    return {"message": "Kayıp talebi açıldı", "data": record}

@app.post("/found-items")
def create_found_item(item: ItemRequest):
    record = {"id": len(found_items) + 1, **item.dict(), "status": "AT_DESK"}
    found_items.append(record)

    # Yeni buluntu girilince açık kayıp talepleriyle eşleştir
    new_matches = []
    for lost in lost_reports:
        if lost["status"] == "OPEN":
            score = calculate_score(lost, record)
            if score >= 70:
                match = {
                    "lost_id": lost["id"],
                    "lost_title": lost["title"],
                    "student": lost["owner_or_desk"],
                    "found_id": record["id"],
                    "found_title": record["title"],
                    "desk": record["owner_or_desk"],
                    "score": score,
                }
                matches.append(match)
                new_matches.append(match)

    return {"message": "Buluntu envantere eklendi", "data": record, "matches": new_matches}

@app.get("/dashboard")
def get_dashboard():
    return {
        "lost_reports": lost_reports,
        "found_items": found_items,
        "matches": matches,
    }