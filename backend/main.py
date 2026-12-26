import hashlib
import hmac
import os
import re
import secrets
import string
from datetime import datetime, timedelta, timezone
from io import BytesIO
from pathlib import Path
from typing import Annotated, Literal
from uuid import uuid4

from fastapi import Depends, FastAPI, File, Form, HTTPException, Request, Response, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from PIL import Image, UnidentifiedImageError
from pydantic import BaseModel, Field
from sqlalchemy import (
    Boolean,
    CheckConstraint,
    DateTime,
    ForeignKey,
    Integer,
    String,
    UniqueConstraint,
    create_engine,
    delete,
    select,
)
from sqlalchemy.orm import DeclarativeBase, Mapped, Session, mapped_column, sessionmaker

from backend.image_similarity import ImageSimilarityError, ImageSimilarityService, similarity_from_images
from backend.matching import (
    MATCHING_ALGORITHM_VERSION,
    MATCH_THRESHOLD,
    calculate_score,
    calculate_score_breakdown,
    score_match,
)
from backend.migrations import migrate_schema


ROOT_DIR = Path(__file__).resolve().parent.parent
UPLOAD_DIR = Path(os.getenv("UPLOAD_DIR", str(ROOT_DIR / "backend" / "uploads"))).resolve()
FRONTEND_DIR = ROOT_DIR / "frontend"
DATABASE_URL = os.getenv("DATABASE_URL")
if not DATABASE_URL or not DATABASE_URL.startswith("mysql+pymysql://"):
    raise RuntimeError("Uygulama için MySQL DATABASE_URL ayarlanmalıdır.")
SESSION_COOKIE = "deu_session"
SESSION_HOURS = 12
MAX_IMAGE_BYTES = 5 * 1024 * 1024
CLAIM_THRESHOLD = 60
ITEM_CATEGORIES = ("Elektronik", "Cüzdan", "Öğrenci Kartı", "Anahtar", "Çanta", "Giyim", "Diğer")

engine = create_engine(DATABASE_URL, pool_pre_ping=True)
SessionLocal = sessionmaker(bind=engine, autoflush=False, expire_on_commit=False)
image_similarity_service = ImageSimilarityService(UPLOAD_DIR)


class Base(DeclarativeBase):
    pass


class Faculty(Base):
    __tablename__ = "fakulteler"

    id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str] = mapped_column(String(120), unique=True)
    campus: Mapped[str] = mapped_column(String(120), default="")
    location: Mapped[str] = mapped_column(String(160), default="")


class ItemCategory(Base):
    __tablename__ = "esya_kategorileri"

    id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str] = mapped_column(String(60), unique=True)


class Student(Base):
    __tablename__ = "ogrenciler"

    id: Mapped[int] = mapped_column(primary_key=True)
    email: Mapped[str] = mapped_column(String(320), unique=True, index=True)
    display_name: Mapped[str] = mapped_column(String(120))
    password_hash: Mapped[str] = mapped_column(String(256))
    faculty_id: Mapped[int | None] = mapped_column(ForeignKey("fakulteler.id"), nullable=True)

    @property
    def role(self) -> str:
        return "student"


class SecurityStaff(Base):
    __tablename__ = "guvenlik_personeli"

    id: Mapped[int] = mapped_column(primary_key=True)
    email: Mapped[str] = mapped_column(String(320), unique=True, index=True)
    display_name: Mapped[str] = mapped_column(String(120))
    password_hash: Mapped[str] = mapped_column(String(256))
    is_admin: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    authorized_by_id: Mapped[int | None] = mapped_column(
        ForeignKey("guvenlik_personeli.id"), nullable=True, index=True
    )

    @property
    def role(self) -> str:
        return "admin" if self.is_admin else "security"


class LoginSession(Base):
    __tablename__ = "kullanici_oturumlari"
    __table_args__ = (
        CheckConstraint(
            "(student_id IS NOT NULL AND security_staff_id IS NULL) OR "
            "(student_id IS NULL AND security_staff_id IS NOT NULL)",
            name="ck_oturum_exactly_one_account",
        ),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    token_hash: Mapped[str] = mapped_column(String(64), unique=True, index=True)
    student_id: Mapped[int | None] = mapped_column(ForeignKey("ogrenciler.id", ondelete="CASCADE"), nullable=True)
    security_staff_id: Mapped[int | None] = mapped_column(
        ForeignKey("guvenlik_personeli.id", ondelete="CASCADE"), nullable=True
    )
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), index=True)


AuthenticatedUser = Student | SecurityStaff


class LostReport(Base):
    __tablename__ = "kayip_ilanlari"

    id: Mapped[int] = mapped_column(primary_key=True)
    owner_id: Mapped[int] = mapped_column(ForeignKey("ogrenciler.id"), index=True)
    title: Mapped[str] = mapped_column(String(120))
    category: Mapped[str] = mapped_column(String(60), index=True)
    category_id: Mapped[int | None] = mapped_column(ForeignKey("esya_kategorileri.id"), nullable=True, index=True)
    color: Mapped[str] = mapped_column(String(60), default="")
    material: Mapped[str] = mapped_column(String(120), default="")
    description: Mapped[str] = mapped_column(String(1000), default="")
    faculty: Mapped[str] = mapped_column(String(120), default="")
    faculty_id: Mapped[int | None] = mapped_column(ForeignKey("fakulteler.id"), nullable=True, index=True)
    location: Mapped[str] = mapped_column(String(160))
    lost_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), index=True)
    image_name: Mapped[str | None] = mapped_column(String(80), nullable=True)
    status: Mapped[str] = mapped_column(String(24), default="OPEN", index=True)
    claim_only: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)


class FoundItem(Base):
    __tablename__ = "buluntu_ilanlari"

    id: Mapped[int] = mapped_column(primary_key=True)
    created_by: Mapped[int] = mapped_column(ForeignKey("guvenlik_personeli.id"), index=True)
    title: Mapped[str] = mapped_column(String(120))
    category: Mapped[str] = mapped_column(String(60), index=True)
    category_id: Mapped[int | None] = mapped_column(ForeignKey("esya_kategorileri.id"), nullable=True, index=True)
    color: Mapped[str] = mapped_column(String(60), default="")
    material: Mapped[str] = mapped_column(String(120), default="")
    description: Mapped[str] = mapped_column(String(1000), default="")
    faculty: Mapped[str] = mapped_column(String(120), default="")
    faculty_id: Mapped[int | None] = mapped_column(ForeignKey("fakulteler.id"), nullable=True, index=True)
    location: Mapped[str] = mapped_column(String(160))
    found_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), index=True)
    image_name: Mapped[str | None] = mapped_column(String(80), nullable=True)
    status: Mapped[str] = mapped_column(String(24), default="ACTIVE", index=True)

class Match(Base):
    __tablename__ = "eslesmeler"
    __table_args__ = (UniqueConstraint("lost_report_id", "found_item_id"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    lost_report_id: Mapped[int] = mapped_column(ForeignKey("kayip_ilanlari.id"), index=True)
    found_item_id: Mapped[int] = mapped_column(ForeignKey("buluntu_ilanlari.id"), index=True)
    score: Mapped[int] = mapped_column(Integer)
    visual_score: Mapped[int | None] = mapped_column(Integer, nullable=True)


class Notification(Base):
    __tablename__ = "bildirimler"
    __table_args__ = (UniqueConstraint("student_id", "match_id"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    student_id: Mapped[int] = mapped_column(ForeignKey("ogrenciler.id", ondelete="CASCADE"), index=True)
    match_id: Mapped[int] = mapped_column(ForeignKey("eslesmeler.id", ondelete="CASCADE"), index=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=lambda: datetime.now(timezone.utc), index=True
    )
    read_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)


class SystemSetting(Base):
    __tablename__ = "sistem_ayarlari"

    key: Mapped[str] = mapped_column(String(100), primary_key=True)
    value: Mapped[str] = mapped_column(String(100))


class Claim(Base):
    __tablename__ = "teslim_kodlari"

    id: Mapped[int] = mapped_column(primary_key=True)
    match_id: Mapped[int] = mapped_column(ForeignKey("eslesmeler.id"), index=True)
    student_id: Mapped[int] = mapped_column(ForeignKey("ogrenciler.id"), index=True)
    delivery_code: Mapped[str] = mapped_column(String(12), unique=True, index=True)
    status: Mapped[str] = mapped_column(String(24), default="PENDING", index=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=lambda: datetime.now(timezone.utc))
    delivered_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)


class Credentials(BaseModel):
    email: str = Field(max_length=320)
    password: str = Field(min_length=10, max_length=256)


class LoginRequest(Credentials):
    account_type: Literal["student", "staff"]


class Registration(Credentials):
    display_name: str = Field(min_length=1, max_length=120)


class SecurityUserCreate(Registration):
    pass


class ProfileUpdate(BaseModel):
    current_password: str = Field(min_length=10, max_length=256)
    display_name: str | None = Field(default=None, min_length=1, max_length=120)
    new_password: str | None = Field(default=None, min_length=10, max_length=256)


class DeliveryVerification(BaseModel):
    delivery_code: str = Field(min_length=8, max_length=12)


app = FastAPI(title="DEÜ Kayıp-Buluntu Sistemi")
app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://127.0.0.1:5500",
        "http://localhost:5500",
        "http://127.0.0.1:8000",
        "http://localhost:8000",
    ],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


def hash_password(password: str, salt: bytes | None = None) -> str:
    salt = salt or secrets.token_bytes(16)
    digest = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt, 310_000)
    return f"{salt.hex()}${digest.hex()}"


def verify_password(password: str, stored_hash: str) -> bool:
    try:
        salt_hex, digest_hex = stored_hash.split("$", 1)
        expected = bytes.fromhex(digest_hex)
        actual = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), bytes.fromhex(salt_hex), 310_000)
        return hmac.compare_digest(actual, expected)
    except (ValueError, TypeError):
        return False


def token_digest(token: str) -> str:
    return hashlib.sha256(token.encode("utf-8")).hexdigest()


def as_utc(value: datetime) -> datetime:
    if value.tzinfo is None:
        return value.replace(tzinfo=timezone.utc)
    return value.astimezone(timezone.utc)


def datetime_data(value: datetime) -> str:
    return as_utc(value).isoformat()


def public_user(user: AuthenticatedUser) -> dict:
    return {"id": user.id, "email": user.email, "display_name": user.display_name, "role": user.role}


def session_account_column(user: AuthenticatedUser):
    if isinstance(user, Student):
        return LoginSession.student_id
    return LoginSession.security_staff_id


def establish_session(response: Response, db: Session, user: AuthenticatedUser) -> None:
    raw_token = secrets.token_urlsafe(32)
    expires_at = datetime.now(timezone.utc) + timedelta(hours=SESSION_HOURS)
    values = {
        "token_hash": token_digest(raw_token),
        "expires_at": expires_at,
        session_account_column(user).key: user.id,
    }
    db.add(LoginSession(**values))
    db.commit()
    response.set_cookie(
        SESSION_COOKIE,
        raw_token,
        httponly=True,
        secure=os.getenv("COOKIE_SECURE", "false").lower() == "true",
        samesite="lax",
        max_age=SESSION_HOURS * 60 * 60,
        path="/",
    )


def get_current_user(
    request: Request,
    db: Annotated[Session, Depends(get_db)],
) -> AuthenticatedUser:
    token = request.cookies.get(SESSION_COOKIE)
    if not token:
        raise HTTPException(status_code=401, detail="Oturum açmanız gerekiyor.")
    login_session = db.scalar(select(LoginSession).where(LoginSession.token_hash == token_digest(token)))
    if login_session is None:
        raise HTTPException(status_code=401, detail="Oturumunuz sona erdi.")
    expires_at = as_utc(login_session.expires_at)
    if expires_at <= datetime.now(timezone.utc):
        raise HTTPException(status_code=401, detail="Oturumunuz sona erdi.")
    account_refs = [
        (Student, login_session.student_id),
        (SecurityStaff, login_session.security_staff_id),
    ]
    linked_accounts = [(model, account_id) for model, account_id in account_refs if account_id is not None]
    if len(linked_accounts) != 1:
        raise HTTPException(status_code=401, detail="Oturum hesabı geçersiz.")
    model, account_id = linked_accounts[0]
    user = db.get(model, account_id)
    if user is None:
        raise HTTPException(status_code=401, detail="Kullanıcı bulunamadı.")
    return user


def require_roles(*roles: str):
    def role_dependency(user: Annotated[AuthenticatedUser, Depends(get_current_user)]) -> AuthenticatedUser:
        if user.role not in roles:
            raise HTTPException(status_code=403, detail="Bu işlem için yetkiniz yok.")
        return user

    return role_dependency


def normalize_email(email: str) -> str:
    normalized = email.strip().lower()
    if normalized.count("@") != 1 or any(character.isspace() for character in normalized):
        raise HTTPException(status_code=422, detail="Geçerli bir e-posta adresi girin.")
    return normalized


def validate_password(password: str) -> None:
    if len(password) < 10:
        raise HTTPException(status_code=422, detail="Şifre en az 10 karakter olmalıdır.")


def find_account_by_email(db: Session, email: str) -> AuthenticatedUser | None:
    for model in (Student, SecurityStaff):
        user = db.scalar(select(model).where(model.email == email))
        if user is not None:
            return user
    return None


def register_user(
    db: Session,
    email: str,
    display_name: str,
    password: str,
    role: str,
    authorized_by_id: int | None = None,
) -> AuthenticatedUser:
    email = normalize_email(email)
    validate_password(password)
    if find_account_by_email(db, email) is not None:
        raise HTTPException(status_code=409, detail="Bu e-posta adresi zaten kayıtlı.")
    values = {
        "email": email,
        "display_name": display_name.strip(),
        "password_hash": hash_password(password),
    }
    if role == "student":
        user = Student(**values)
    elif role in {"security", "admin"}:
        user = SecurityStaff(
            **values,
            is_admin=role == "admin",
            authorized_by_id=authorized_by_id,
        )
    else:
        raise ValueError(f"Desteklenmeyen hesap türü: {role}")
    db.add(user)
    db.commit()
    db.refresh(user)
    return user


def resolve_faculty_id(db: Session, name: str) -> int | None:
    if not name:
        return None
    faculty = db.scalar(select(Faculty).where(Faculty.name == name))
    if faculty is None:
        faculty = Faculty(name=name)
        db.add(faculty)
        db.flush()
    return faculty.id


def resolve_category_id(db: Session, name: str) -> int:
    category = db.scalar(select(ItemCategory).where(ItemCategory.name == name))
    if category is None:
        category = ItemCategory(name=name)
        db.add(category)
        db.flush()
    return category.id


def clean_text(value: str, field: str, max_length: int, required: bool = False) -> str:
    cleaned = value.strip()
    if required and not cleaned:
        raise HTTPException(status_code=422, detail=f"{field} boş bırakılamaz.")
    if len(cleaned) > max_length:
        raise HTTPException(status_code=422, detail=f"{field} en fazla {max_length} karakter olabilir.")
    return cleaned


def inspect_image(contents: bytes) -> Image.Image:
    if not contents or len(contents) > MAX_IMAGE_BYTES:
        raise HTTPException(status_code=413, detail="Görsel boş veya 5 MB sınırını aşıyor.")
    try:
        image = Image.open(BytesIO(contents))
        if image.width * image.height > 20_000_000:
            raise HTTPException(status_code=413, detail="Görsel çözünürlüğü çok yüksek.")
        image.verify()
        image = Image.open(BytesIO(contents))
        if image.width * image.height > 20_000_000:
            raise HTTPException(status_code=413, detail="Görsel çözünürlüğü çok yüksek.")
        image.load()
        return image.convert("RGB")
    except HTTPException:
        raise
    except (UnidentifiedImageError, OSError, Image.DecompressionBombError) as error:
        raise HTTPException(status_code=415, detail="Yalnızca geçerli bir görsel dosyası yükleyin.") from error


async def store_image(upload: UploadFile | None) -> str | None:
    if upload is None or not upload.filename:
        return None
    contents = await upload.read(MAX_IMAGE_BYTES + 1)
    inspect_image(contents)
    filename = f"{uuid4().hex}.jpg"
    UPLOAD_DIR.mkdir(parents=True, exist_ok=True)
    image = inspect_image(contents)
    image.save(UPLOAD_DIR / filename, format="JPEG", quality=90, optimize=True)
    return filename


def image_similarity_names(
    left_name: str | None,
    right_name: str | None,
    left_color: str | None = None,
    right_color: str | None = None,
) -> int | None:
    try:
        return image_similarity_service.compare_names(left_name, right_name, left_color, right_color)
    except ImageSimilarityError as error:
        raise HTTPException(status_code=500, detail=str(error)) from error


def add_match_if_eligible(db: Session, lost: LostReport, found: FoundItem) -> None:
    match = db.scalar(
        select(Match).where(
            Match.lost_report_id == lost.id,
            Match.found_item_id == found.id,
        )
    )
    if not score_match(lost, found, None).matchable:
        if match is not None:
            db.delete(match)
        return
    visual_score = image_similarity_names(
        lost.image_name,
        found.image_name,
        lost.color,
        found.color,
    )
    result = score_match(lost, found, visual_score)
    if match is None:
        match = Match(
            lost_report_id=lost.id,
            found_item_id=found.id,
            score=result.score,
            visual_score=visual_score,
        )
        db.add(match)
        db.flush()
    else:
        match.score = result.score
        match.visual_score = visual_score

    if result.score >= MATCH_THRESHOLD:
        notification = db.scalar(
            select(Notification.id).where(
                Notification.student_id == lost.owner_id,
                Notification.match_id == match.id,
            )
        )
        if notification is None:
            db.add(Notification(student_id=lost.owner_id, match_id=match.id))


def add_matches_for_lost(db: Session, lost: LostReport) -> None:
    found_items = db.scalars(select(FoundItem).where(FoundItem.status == "ACTIVE")).all()
    for found in found_items:
        add_match_if_eligible(db, lost, found)


def add_matches_for_found(db: Session, found: FoundItem) -> None:
    lost_reports = db.scalars(select(LostReport).where(LostReport.status == "OPEN")).all()
    for lost in lost_reports:
        add_match_if_eligible(db, lost, found)


def refresh_matching_algorithm(db: Session) -> None:
    setting = db.get(SystemSetting, "matching_algorithm_version")
    if setting is not None and setting.value == str(MATCHING_ALGORITHM_VERSION):
        return
    lost_reports = db.scalars(select(LostReport).where(LostReport.status == "OPEN")).all()
    found_items = db.scalars(select(FoundItem).where(FoundItem.status == "ACTIVE")).all()
    for item in [*lost_reports, *found_items]:
        if item.image_name and not item.color:
            item.color = image_similarity_service.color_name(item.image_name) or ""
    for lost in lost_reports:
        for found in found_items:
            add_match_if_eligible(db, lost, found)
    if setting is None:
        setting = SystemSetting(key="matching_algorithm_version", value=str(MATCHING_ALGORITHM_VERSION))
        db.add(setting)
    else:
        setting.value = str(MATCHING_ALGORITHM_VERSION)
    db.commit()


def image_url(name: str | None) -> str | None:
    return f"/images/{name}" if name else None


def lost_data(item: LostReport) -> dict:
    return {
        "id": item.id,
        "title": item.title,
        "category": item.category,
        "color": item.color,
        "material": item.material,
        "description": item.description,
        "faculty": item.faculty,
        "faculty_id": item.faculty_id,
        "location": item.location,
        "lost_at": datetime_data(item.lost_at),
        "image_url": image_url(item.image_name),
        "status": item.status,
    }


def found_data(item: FoundItem) -> dict:
    return {
        "id": item.id,
        "created_by": item.created_by,
        "title": item.title,
        "category": item.category,
        "color": item.color,
        "material": item.material,
        "description": item.description,
        "faculty": item.faculty,
        "faculty_id": item.faculty_id,
        "location": item.location,
        "found_at": datetime_data(item.found_at),
        "image_url": image_url(item.image_name),
        "status": item.status,
    }


def match_data(db: Session, match: Match) -> dict:
    lost = db.get(LostReport, match.lost_report_id)
    found = db.get(FoundItem, match.found_item_id)
    student = db.get(Student, lost.owner_id)
    result = score_match(lost, found, match.visual_score)
    return {
        "id": match.id,
        "lost_id": lost.id,
        "lost_title": lost.title,
        "student": student.display_name,
        "found_id": found.id,
        "found_title": found.title,
        "found_image_url": image_url(found.image_name),
        "desk": found.location,
        "score": match.score,
        "visual_score": match.visual_score,
        "raw_score": result.raw_score,
        "coverage": result.coverage,
        "confidence": result.confidence,
        "level": result.level,
        "breakdown": result.breakdown,
        "missing_criteria": result.missing_criteria,
        "mismatched_criteria": result.mismatched_criteria,
        "matched_criteria": result.matched_criteria,
        "lost": lost_data(lost),
        "found": found_data(found),
    }


def notification_data(db: Session, notification: Notification) -> dict:
    match = db.get(Match, notification.match_id)
    match_result = match_data(db, match)
    found = match_result["found"]
    return {
        "id": notification.id,
        "type": "match",
        "title": "Yeni bir olası eşleşme bulundu",
        "message": f"{found['title']} ilanı kayıp eşyanızla benzerlik gösteriyor.",
        "created_at": datetime_data(notification.created_at),
        "read": notification.read_at is not None,
        "match": match_result,
    }


def claim_data(db: Session, claim: Claim, include_code: bool = False) -> dict:
    match = db.get(Match, claim.match_id)
    found = db.get(FoundItem, match.found_item_id)
    lost = db.get(LostReport, match.lost_report_id)
    student = db.get(Student, claim.student_id)
    result = {
        "id": claim.id,
        "match_id": match.id,
        "found_title": found.title,
        "found_item_id": found.id,
        "found": found_data(found),
        "lost_title": lost.title,
        "student_name": student.display_name,
        "student_email": student.email,
        "created_at": datetime_data(claim.created_at),
        "delivered_at": datetime_data(claim.delivered_at) if claim.delivered_at else None,
        "status": claim.status,
    }
    if include_code and claim.status == "PENDING":
        result["delivery_code"] = claim.delivery_code
    return result


@app.on_event("startup")
def startup() -> None:
    UPLOAD_DIR.mkdir(parents=True, exist_ok=True)
    migrate_schema(engine, Base.metadata)
    Base.metadata.create_all(bind=engine)
    with SessionLocal() as db:
        for category_name in ITEM_CATEGORIES:
            resolve_category_id(db, category_name)
        db.commit()
    admin_email = os.getenv("ADMIN_EMAIL")
    admin_password = os.getenv("ADMIN_PASSWORD")
    if bool(admin_email) != bool(admin_password):
        raise RuntimeError("İlk yönetici için ADMIN_EMAIL ve ADMIN_PASSWORD birlikte ayarlanmalıdır.")
    if admin_email and admin_password:
        validate_password(admin_password)
        with SessionLocal() as db:
            normalized = normalize_email(admin_email)
            if db.scalar(
                select(SecurityStaff.id).where(
                    SecurityStaff.email == normalized,
                    SecurityStaff.is_admin.is_(True),
                )
            ) is None:
                register_user(db, normalized, "Sistem Yöneticisi", admin_password, "admin")
    with SessionLocal() as db:
        refresh_matching_algorithm(db)


@app.post("/auth/register")
def register(payload: Registration, response: Response, db: Annotated[Session, Depends(get_db)]):
    email = normalize_email(payload.email)
    if not email.endswith("@ogr.deu.edu.tr"):
        raise HTTPException(status_code=422, detail="Öğrenci kaydı @ogr.deu.edu.tr adresiyle yapılmalıdır.")
    user = register_user(db, email, clean_text(payload.display_name, "Ad", 120, True), payload.password, "student")
    establish_session(response, db, user)
    return {"user": public_user(user), "notice": "Proje hesabıdır; e-posta adresi okul tarafından doğrulanmaz."}


@app.post("/auth/login")
def login(payload: LoginRequest, response: Response, db: Annotated[Session, Depends(get_db)]):
    email = normalize_email(payload.email)
    user = find_account_by_email(db, email)
    if user is None or not verify_password(payload.password, user.password_hash):
        raise HTTPException(status_code=401, detail="E-posta veya şifre hatalı.")
    if (payload.account_type == "student") != (user.role == "student"):
        expected = "öğrenci" if payload.account_type == "student" else "yönetici/güvenlik"
        raise HTTPException(status_code=403, detail=f"Bu hesap {expected} girişi için kullanılamaz.")
    establish_session(response, db, user)
    return {"user": public_user(user)}


@app.post("/auth/logout")
def logout(
    request: Request,
    response: Response,
    db: Annotated[Session, Depends(get_db)],
):
    token = request.cookies.get(SESSION_COOKIE)
    if token:
        login_session = db.scalar(select(LoginSession).where(LoginSession.token_hash == token_digest(token)))
        if login_session is not None:
            db.delete(login_session)
            db.commit()
    response.delete_cookie(SESSION_COOKIE, path="/", httponly=True, samesite="lax")
    return {"message": "Oturum kapatıldı."}


@app.get("/auth/me")
def who_am_i(user: Annotated[AuthenticatedUser, Depends(get_current_user)]):
    return {"user": public_user(user)}


@app.patch("/auth/profile")
def update_profile(
    payload: ProfileUpdate,
    request: Request,
    user: Annotated[AuthenticatedUser, Depends(get_current_user)],
    db: Annotated[Session, Depends(get_db)],
):
    if not verify_password(payload.current_password, user.password_hash):
        raise HTTPException(status_code=401, detail="Mevcut şifre hatalı.")
    if payload.display_name is not None:
        user.display_name = clean_text(payload.display_name, "Ad", 120, True)
    if payload.new_password is not None:
        user.password_hash = hash_password(payload.new_password)
        current_token = request.cookies.get(SESSION_COOKIE)
        db.query(LoginSession).filter(
            session_account_column(user) == user.id,
            LoginSession.token_hash != token_digest(current_token or ""),
        ).delete(synchronize_session=False)
    db.commit()
    return {"user": public_user(user)}


@app.post("/admin/security-users", status_code=201)
def create_security_user(
    payload: SecurityUserCreate,
    db: Annotated[Session, Depends(get_db)],
    admin: Annotated[AuthenticatedUser, Depends(require_roles("admin"))],
):
    if not isinstance(admin, SecurityStaff) or not admin.is_admin:
        raise HTTPException(status_code=403, detail="Yalnızca yönetici güvenlik hesabı oluşturabilir.")
    user = register_user(
        db,
        payload.email,
        clean_text(payload.display_name, "Ad", 120, True),
        payload.password,
        "security",
        authorized_by_id=admin.id,
    )
    return {"user": public_user(user)}


@app.post("/lost-reports", status_code=201)
async def create_lost_report(
    user: Annotated[AuthenticatedUser, Depends(require_roles("student"))],
    db: Annotated[Session, Depends(get_db)],
    title: Annotated[str, Form()],
    category: Annotated[str, Form()],
    location: Annotated[str, Form()],
    lost_at: Annotated[datetime, Form()],
    color: Annotated[str, Form()] = "",
    material: Annotated[str, Form()] = "",
    description: Annotated[str, Form()] = "",
    faculty: Annotated[str, Form()] = "",
    image: Annotated[UploadFile | None, File()] = None,
):
    title = clean_text(title, "Eşya adı", 120, True)
    category = clean_text(category, "Kategori", 60, True)
    location = clean_text(location, "Konum", 160, True)
    image_name = await store_image(image)
    color_value = clean_text(color, "Renk", 60)
    if not color_value and image_name:
        color_value = image_similarity_service.color_name(image_name) or ""
    faculty_value = clean_text(faculty, "Fakülte", 120)
    report = LostReport(
        owner_id=user.id,
        title=title,
        category=category,
        category_id=resolve_category_id(db, category),
        color=color_value,
        material=clean_text(material, "Malzeme", 120),
        description=clean_text(description, "Açıklama", 1000),
        faculty=faculty_value,
        faculty_id=resolve_faculty_id(db, faculty_value),
        location=location,
        lost_at=as_utc(lost_at),
        image_name=image_name,
    )
    try:
        db.add(report)
        db.flush()
        add_matches_for_lost(db, report)
        db.commit()
    except Exception:
        db.rollback()
        if image_name:
            (UPLOAD_DIR / image_name).unlink(missing_ok=True)
        raise
    db.refresh(report)
    return {"message": "Kayıp ilanı oluşturuldu.", "data": lost_data(report)}


@app.get("/lost-reports")
def get_lost_reports(
    user: Annotated[AuthenticatedUser, Depends(get_current_user)],
    db: Annotated[Session, Depends(get_db)],
):
    query = (
        select(LostReport)
        .where(LostReport.status != "DELETED", LostReport.claim_only.is_(False))
        .order_by(LostReport.id.desc())
    )
    if user.role == "student":
        query = query.where(LostReport.owner_id == user.id)
    return [lost_data(item) for item in db.scalars(query).all()]


@app.delete("/lost-reports/{report_id}")
def delete_lost_report(
    report_id: int,
    user: Annotated[AuthenticatedUser, Depends(require_roles("student"))],
    db: Annotated[Session, Depends(get_db)],
):
    report = db.get(LostReport, report_id)
    if report is None or report.owner_id != user.id:
        raise HTTPException(status_code=404, detail="Kayıp ilanı bulunamadı.")
    if report.status != "OPEN":
        raise HTTPException(status_code=409, detail="Yalnızca açık ve teslim talebi olmayan kayıp ilanları silinebilir.")

    match_ids = select(Match.id).where(Match.lost_report_id == report.id)
    db.execute(delete(Notification).where(Notification.match_id.in_(match_ids)))
    report.status = "DELETED"
    db.commit()
    return {"message": "Kayıp ilanı silindi."}


@app.post("/found-items", status_code=201)
async def create_found_item(
    user: Annotated[AuthenticatedUser, Depends(require_roles("security", "admin"))],
    db: Annotated[Session, Depends(get_db)],
    title: Annotated[str, Form()],
    category: Annotated[str, Form()],
    location: Annotated[str, Form()],
    found_at: Annotated[datetime, Form()],
    color: Annotated[str, Form()] = "",
    material: Annotated[str, Form()] = "",
    description: Annotated[str, Form()] = "",
    faculty: Annotated[str, Form()] = "",
    image: Annotated[UploadFile | None, File()] = None,
):
    title = clean_text(title, "Eşya adı", 120, True)
    category = clean_text(category, "Kategori", 60, True)
    location = clean_text(location, "Konum", 160, True)
    image_name = await store_image(image)
    color_value = clean_text(color, "Renk", 60)
    if not color_value and image_name:
        color_value = image_similarity_service.color_name(image_name) or ""
    faculty_value = clean_text(faculty, "Fakülte", 120)
    item = FoundItem(
        created_by=user.id,
        title=title,
        category=category,
        category_id=resolve_category_id(db, category),
        color=color_value,
        material=clean_text(material, "Malzeme", 120),
        description=clean_text(description, "Açıklama", 1000),
        faculty=faculty_value,
        faculty_id=resolve_faculty_id(db, faculty_value),
        location=location,
        found_at=as_utc(found_at),
        image_name=image_name,
    )
    try:
        db.add(item)
        db.flush()
        add_matches_for_found(db, item)
        db.commit()
    except Exception:
        db.rollback()
        if image_name:
            (UPLOAD_DIR / image_name).unlink(missing_ok=True)
        raise
    db.refresh(item)
    return {"message": "Buluntu ilanı oluşturuldu.", "data": found_data(item)}


@app.get("/found-items")
def get_found_items(
    user: Annotated[AuthenticatedUser, Depends(get_current_user)],
    db: Annotated[Session, Depends(get_db)],
    faculty: str | None = None,
    category: str | None = None,
    date_from: datetime | None = None,
    date_to: datetime | None = None,
):
    query = select(FoundItem).where(FoundItem.status != "DELETED").order_by(FoundItem.found_at.desc())
    if user.role == "student":
        query = query.where(FoundItem.status == "ACTIVE")
    if faculty:
        query = query.where(FoundItem.faculty == faculty)
    if category:
        query = query.where(FoundItem.category == category)
    if date_from:
        query = query.where(FoundItem.found_at >= as_utc(date_from))
    if date_to:
        query = query.where(FoundItem.found_at <= as_utc(date_to))
    return [found_data(item) for item in db.scalars(query).all()]


@app.delete("/found-items/{item_id}")
def delete_found_item(
    item_id: int,
    user: Annotated[AuthenticatedUser, Depends(require_roles("security", "admin"))],
    db: Annotated[Session, Depends(get_db)],
):
    item = db.get(FoundItem, item_id)
    if item is None or (user.role != "admin" and item.created_by != user.id):
        raise HTTPException(status_code=404, detail="Buluntu ilanı bulunamadı.")
    if item.status != "ACTIVE":
        raise HTTPException(status_code=409, detail="Yalnızca aktif ve teslim talebi olmayan buluntu ilanları silinebilir.")

    match_ids = select(Match.id).where(Match.found_item_id == item.id)
    db.execute(delete(Notification).where(Notification.match_id.in_(match_ids)))
    item.status = "DELETED"
    db.commit()
    return {"message": "Buluntu ilanı silindi."}


@app.get("/matches")
def get_matches(
    user: Annotated[AuthenticatedUser, Depends(require_roles("student"))],
    db: Annotated[Session, Depends(get_db)],
):
    query = (
        select(Match)
        .join(LostReport, Match.lost_report_id == LostReport.id)
        .join(FoundItem, Match.found_item_id == FoundItem.id)
        .where(
            LostReport.owner_id == user.id,
            LostReport.status == "OPEN",
            FoundItem.status == "ACTIVE",
            Match.score >= MATCH_THRESHOLD,
        )
        .order_by(Match.score.desc())
    )
    return [match_data(db, match) for match in db.scalars(query).all()]


@app.get("/notifications")
def get_notifications(
    user: Annotated[AuthenticatedUser, Depends(require_roles("student"))],
    db: Annotated[Session, Depends(get_db)],
):
    query = (
        select(Notification)
        .join(Match, Notification.match_id == Match.id)
        .join(LostReport, Match.lost_report_id == LostReport.id)
        .join(FoundItem, Match.found_item_id == FoundItem.id)
        .where(
            Notification.student_id == user.id,
            Match.score >= MATCH_THRESHOLD,
            LostReport.status.in_(("OPEN", "CLAIM_PENDING")),
            FoundItem.status.in_(("ACTIVE", "CLAIMED")),
        )
        .order_by(Notification.created_at.desc())
    )
    return [notification_data(db, item) for item in db.scalars(query).all()]


@app.post("/notifications/read")
def mark_notifications_read(
    user: Annotated[AuthenticatedUser, Depends(require_roles("student"))],
    db: Annotated[Session, Depends(get_db)],
):
    notifications = db.scalars(
        select(Notification).where(Notification.student_id == user.id, Notification.read_at.is_(None))
    ).all()
    now = datetime.now(timezone.utc)
    for notification in notifications:
        notification.read_at = now
    db.commit()
    return {"updated": len(notifications)}


@app.get("/matches/all")
def get_all_matches(
    user: Annotated[AuthenticatedUser, Depends(require_roles("security", "admin"))],
    db: Annotated[Session, Depends(get_db)],
):
    query = (
        select(Match)
        .join(LostReport, Match.lost_report_id == LostReport.id)
        .join(FoundItem, Match.found_item_id == FoundItem.id)
        .where(LostReport.status == "OPEN", FoundItem.status == "ACTIVE")
        .where(Match.score >= MATCH_THRESHOLD)
        .order_by(Match.score.desc())
    )
    if user.role == "security":
        query = query.where(FoundItem.created_by == user.id)
    return [match_data(db, match) for match in db.scalars(query).all()]


@app.get("/claims/mine")
def get_my_claims(
    user: Annotated[AuthenticatedUser, Depends(require_roles("student"))],
    db: Annotated[Session, Depends(get_db)],
):
    claims = db.scalars(select(Claim).where(Claim.student_id == user.id).order_by(Claim.id.desc())).all()
    return [claim_data(db, claim, include_code=True) for claim in claims]


def new_delivery_code(db: Session) -> str:
    alphabet = string.ascii_uppercase + string.digits
    code = "DEU-" + "".join(secrets.choice(alphabet) for _ in range(4))
    while db.scalar(select(Claim.id).where(Claim.delivery_code == code)) is not None:
        code = "DEU-" + "".join(secrets.choice(alphabet) for _ in range(4))
    return code


@app.post("/matches/{match_id}/claims", status_code=201)
def create_claim(
    match_id: int,
    user: Annotated[AuthenticatedUser, Depends(require_roles("student"))],
    db: Annotated[Session, Depends(get_db)],
):
    match = db.get(Match, match_id)
    if match is None:
        raise HTTPException(status_code=404, detail="Eşleşme bulunamadı.")
    lost = db.get(LostReport, match.lost_report_id)
    found = db.get(FoundItem, match.found_item_id)
    if lost.owner_id != user.id:
        raise HTTPException(status_code=403, detail="Bu eşleşme sizin ilanınıza ait değil.")
    if match.score < CLAIM_THRESHOLD:
        raise HTTPException(status_code=409, detail="Bu eşleşmenin puanı teslim talebi için yeterli değil.")
    if found.status != "ACTIVE" or lost.status != "OPEN":
        raise HTTPException(status_code=409, detail="Bu ilan için artık teslim talebi oluşturulamıyor.")
    existing = db.scalar(select(Claim).where(Claim.match_id == match.id, Claim.status == "PENDING"))
    if existing is not None:
        raise HTTPException(status_code=409, detail="Bu eşleşme için bekleyen bir talebiniz var.")
    claim = Claim(match_id=match.id, student_id=user.id, delivery_code=new_delivery_code(db))
    found.status = "CLAIMED"
    lost.status = "CLAIM_PENDING"
    db.add(claim)
    db.commit()
    db.refresh(claim)
    return {"message": "Teslim talebi oluşturuldu.", "data": claim_data(db, claim, include_code=True)}


@app.post("/found-items/{item_id}/claims", status_code=201)
def create_found_item_claim(
    item_id: int,
    user: Annotated[AuthenticatedUser, Depends(require_roles("student"))],
    db: Annotated[Session, Depends(get_db)],
):
    found = db.get(FoundItem, item_id)
    if found is None or found.status != "ACTIVE":
        raise HTTPException(status_code=404, detail="Aktif buluntu ilanı bulunamadı.")

    lost = LostReport(
        owner_id=user.id,
        title=f"{found.title} için doğrudan teslim talebi"[:120],
        category=found.category,
        category_id=found.category_id,
        color=found.color,
        material=found.material,
        description=found.description,
        faculty=found.faculty,
        faculty_id=found.faculty_id,
        location=found.location,
        lost_at=found.found_at,
        status="CLAIM_PENDING",
        claim_only=True,
    )
    db.add(lost)
    db.flush()
    match = Match(
        lost_report_id=lost.id,
        found_item_id=found.id,
        score=0,
        visual_score=None,
    )
    db.add(match)
    db.flush()
    claim = Claim(
        match_id=match.id,
        student_id=user.id,
        delivery_code=new_delivery_code(db),
    )
    found.status = "CLAIMED"
    db.add(claim)
    db.commit()
    db.refresh(claim)
    return {"message": "Teslim talebi oluşturuldu.", "data": claim_data(db, claim, include_code=True)}


@app.post("/claims/{claim_id}/cancel")
def cancel_claim(
    claim_id: int,
    user: Annotated[AuthenticatedUser, Depends(require_roles("student"))],
    db: Annotated[Session, Depends(get_db)],
):
    claim = db.get(Claim, claim_id)
    if claim is None:
        raise HTTPException(status_code=404, detail="Teslim talebi bulunamadı.")
    if claim.student_id != user.id:
        raise HTTPException(status_code=403, detail="Bu talebi iptal etme yetkiniz yok.")
    if claim.status != "PENDING":
        raise HTTPException(status_code=409, detail="Yalnızca bekleyen talepler iptal edilebilir.")
    match = db.get(Match, claim.match_id)
    db.get(FoundItem, match.found_item_id).status = "ACTIVE"
    lost = db.get(LostReport, match.lost_report_id)
    lost.status = "DELETED" if lost.claim_only else "OPEN"
    claim.status = "CANCELLED"
    db.commit()
    return {"message": "Teslim talebi iptal edildi."}


@app.get("/claims/pending")
def get_pending_claims(
    _: Annotated[AuthenticatedUser, Depends(require_roles("security", "admin"))],
    db: Annotated[Session, Depends(get_db)],
):
    claims = db.scalars(select(Claim).where(Claim.status == "PENDING").order_by(Claim.created_at)).all()
    return [claim_data(db, claim) for claim in claims]


@app.post("/claims/verify")
def verify_delivery(
    payload: DeliveryVerification,
    _: Annotated[AuthenticatedUser, Depends(require_roles("security", "admin"))],
    db: Annotated[Session, Depends(get_db)],
):
    claim = db.scalar(select(Claim).where(Claim.delivery_code == payload.delivery_code.strip().upper()))
    if claim is None or claim.status != "PENDING":
        raise HTTPException(status_code=400, detail="Teslim kodu geçersiz veya daha önce kullanılmış.")
    match = db.get(Match, claim.match_id)
    found = db.get(FoundItem, match.found_item_id)
    lost = db.get(LostReport, match.lost_report_id)
    if found.status != "CLAIMED" or lost.status != "CLAIM_PENDING":
        raise HTTPException(status_code=409, detail="İlan durumu teslimata uygun değil.")
    claim.status = "DELIVERED"
    claim.delivered_at = datetime.now(timezone.utc)
    found.status = "DELIVERED"
    lost.status = "DELETED" if lost.claim_only else "DELIVERED"
    db.commit()
    return {"message": "Teslimat doğrulandı ve ilan kapatıldı.", "data": claim_data(db, claim)}


@app.get("/dashboard")
def dashboard(
    user: Annotated[AuthenticatedUser, Depends(get_current_user)],
    db: Annotated[Session, Depends(get_db)],
):
    if user.role == "student":
        return {
            "user": public_user(user),
            "lost_reports": get_lost_reports(user, db),
            "found_items": get_found_items(user, db),
            "matches": get_matches(user, db),
            "claims": get_my_claims(user, db),
        }
    return {
        "user": public_user(user),
        "lost_reports": get_lost_reports(user, db),
        "found_items": get_found_items(user, db),
        "claims": get_pending_claims(user, db),
    }


@app.get("/images/{image_name}")
def get_image(
    image_name: str,
    user: Annotated[AuthenticatedUser, Depends(get_current_user)],
    db: Annotated[Session, Depends(get_db)],
):
    if Path(image_name).name != image_name:
        raise HTTPException(status_code=404, detail="Görsel bulunamadı.")
    lost = db.scalar(select(LostReport).where(LostReport.image_name == image_name))
    found = db.scalar(select(FoundItem).where(FoundItem.image_name == image_name))
    if lost is None and found is None:
        raise HTTPException(status_code=404, detail="Görsel bulunamadı.")
    if lost is not None and user.role == "student" and lost.owner_id != user.id:
        raise HTTPException(status_code=404, detail="Görsel bulunamadı.")
    if found is not None and user.role == "student" and found.status not in {"ACTIVE", "CLAIMED"}:
        raise HTTPException(status_code=404, detail="Görsel bulunamadı.")
    path = UPLOAD_DIR / image_name
    if not path.is_file():
        raise HTTPException(status_code=404, detail="Görsel dosyası bulunamadı.")
    return FileResponse(path, media_type="image/jpeg")


@app.post("/visual-similarity")
async def compare_images(
    left: Annotated[UploadFile, File()],
    right: Annotated[UploadFile, File()],
    _: Annotated[AuthenticatedUser, Depends(get_current_user)],
):
    left_image = inspect_image(await left.read(MAX_IMAGE_BYTES + 1))
    right_image = inspect_image(await right.read(MAX_IMAGE_BYTES + 1))
    score = similarity_from_images(left_image, right_image)
    return {
        "score": score,
        "method": "local color histogram and difference hash",
        "notice": "Bu görsel benzerliği sezgiseldir; eşya sahipliğini doğrulamaz.",
    }


@app.get("/health")
def health():
    return {"status": "ok"}


app.mount("/", StaticFiles(directory=str(FRONTEND_DIR), html=True), name="frontend")
