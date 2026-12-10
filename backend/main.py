import random
import string
from fastapi import FastAPI, HTTPException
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

class DeliverRequest(BaseModel):
    delivery_code: str

def generate_delivery_code() -> str:
    chars = string.ascii_uppercase + string.digits
    suffix = "".join(random.choices(chars, k=4))
    return f"DEU-{suffix}"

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
    code = generate_delivery_code()
    while any(r["delivery_code"] == code for r in lost_reports):
        code = generate_delivery_code()

    record = {
        "id": len(lost_reports) + 1,
        **item.model_dump(),
        "delivery_code": code,
        "status": "OPEN",
    }
    lost_reports.append(record)
    return {"message": "Kayıp talebi açıldı", "data": record}

@app.get("/lost-reports")
def get_lost_reports():
    return lost_reports

@app.post("/found-items")
def create_found_item(item: ItemRequest):
    record = {"id": len(found_items) + 1, **item.model_dump(), "status": "AT_DESK"}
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

@app.post("/lost-reports/{report_id}/deliver")
def deliver_lost_report(report_id: int, payload: DeliverRequest):
    for lost in lost_reports:
        if lost["id"] == report_id:
            if lost["status"] == "DELIVERED":
                raise HTTPException(status_code=400, detail="Bu kayıp talebi zaten teslim edildi.")
            if lost["delivery_code"] != payload.delivery_code.strip().upper():
                raise HTTPException(status_code=400, detail="Teslim kodu hatalı!")
            lost["status"] = "DELIVERED"
            return {"message": "Eşya başarıyla teslim edildi.", "data": lost}
    raise HTTPException(status_code=404, detail="Kayıp talebi bulunamadı.")

@app.get("/dashboard")
def get_dashboard():
    return {
        "lost_reports": lost_reports,
        "found_items": found_items,
        "matches": matches,
    }