import unittest
import os
from datetime import datetime, timedelta, timezone
from pathlib import Path
from tempfile import TemporaryDirectory
from types import SimpleNamespace
from unittest.mock import patch

os.environ.setdefault("DATABASE_URL", "mysql+pymysql://test:test@127.0.0.1/test")

from fastapi import HTTPException
from PIL import Image
from sqlalchemy import create_engine, inspect, select
from sqlalchemy.orm import Session

from backend.main import (
    Base,
    Claim,
    DeliveryVerification,
    FoundItem,
    ItemCategory,
    SecurityStaff,
    Student,
    LostReport,
    Match,
    Notification,
    SystemSetting,
    add_match_if_eligible,
    delete_found_item,
    delete_lost_report,
    create_found_item_claim,
    get_all_matches,
    get_found_items,
    get_lost_reports,
    get_matches,
    get_notifications,
    inspect_image,
    mark_notifications_read,
    register_user,
    refresh_matching_algorithm,
    resolve_category_id,
    similarity_from_images,
    cancel_claim,
    verify_delivery,
)
from backend.image_similarity import (
    ImageSimilarityService,
    color_compatibility_score,
    dominant_color_name,
)
from backend.matching import (
    MATCH_THRESHOLD,
    WEIGHTS,
    confidence_level,
    match_level,
    score_match,
)
from backend.migrations import migrate_schema


def User(*, email, display_name, password_hash, role):
    if role == "student":
        return Student(email=email, display_name=display_name, password_hash=password_hash)
    return SecurityStaff(
        email=email,
        display_name=display_name,
        password_hash=password_hash,
        is_admin=role == "admin",
    )


class MatchingTests(unittest.TestCase):
    def setUp(self):
        self.now = datetime(2026, 12, 17, 12, 0, tzinfo=timezone.utc)
        self.lost = SimpleNamespace(
            title="Siyah cüzdan",
            category="Cüzdan",
            color="Siyah",
            material="Deri",
            features="Fermuarlı mavi kartlık",
            description="",
            location="İİBF, zemin kat",
            faculty="İİBF",
            lost_at=self.now,
        )
        self.found = SimpleNamespace(
            title="Siyah cüzdan",
            category="Cüzdan",
            color="Siyah",
            material="Deri",
            features="Fermuarlı mavi kartlık",
            description="",
            location="İİBF, zemin kat",
            faculty="İİBF",
            found_at=self.now,
        )

    def test_schema_contains_only_the_required_turkish_tables(self):
        engine = create_engine("sqlite:///:memory:")
        Base.metadata.create_all(engine)
        self.assertEqual(
            set(inspect(engine).get_table_names()),
            {
                "fakulteler",
                "esya_kategorileri",
                "ogrenciler",
                "guvenlik_personeli",
                "kullanici_oturumlari",
                "kayip_ilanlari",
                "buluntu_ilanlari",
                "eslesmeler",
                "bildirimler",
                "sistem_ayarlari",
                "teslim_kodlari",
            },
        )

    def test_admin_is_a_privileged_security_account_and_categories_are_reused(self):
        engine = create_engine("sqlite:///:memory:")
        Base.metadata.create_all(engine)
        with Session(engine) as db:
            admin = register_user(db, "admin@test", "Admin", "valid-password", "admin")
            staff = register_user(
                db,
                "security@test",
                "Security",
                "valid-password",
                "security",
                authorized_by_id=admin.id,
            )
            self.assertIsInstance(admin, SecurityStaff)
            self.assertTrue(admin.is_admin)
            self.assertEqual(admin.role, "admin")
            self.assertFalse(staff.is_admin)
            self.assertEqual(staff.authorized_by_id, admin.id)
            category_id = resolve_category_id(db, "Telefon")
            self.assertEqual(resolve_category_id(db, "Telefon"), category_id)
            self.assertEqual(db.query(ItemCategory).count(), 1)

    def test_exact_match_uses_all_requested_weights(self):
        result = score_match(self.lost, self.found, 100)
        self.assertEqual(result.score, 100)
        self.assertEqual(result.raw_score, 100)
        self.assertEqual(result.coverage, 100)
        self.assertEqual(
            {name: criterion["max"] for name, criterion in result.breakdown.items()},
            WEIGHTS,
        )
        self.assertEqual(result.breakdown["category"]["score"], 20)
        self.assertEqual(result.breakdown["visual"]["score"], 40)
        self.assertEqual(result.breakdown["color"]["score"], 5)
        self.assertEqual(result.breakdown["features"]["score"], 5)
        self.assertEqual(result.breakdown["location"]["score"], 15)
        self.assertEqual(result.breakdown["time"]["score"], 15)
        self.assertEqual(result.level, "very_strong")
        self.assertEqual(result.confidence, "high")

    def test_missing_criteria_keep_their_weight_and_lower_confidence(self):
        self.lost.color = ""
        self.found.color = ""
        self.lost.material = ""
        self.found.material = ""
        self.lost.features = ""
        self.found.features = ""
        result = score_match(self.lost, self.found, None)
        self.assertEqual(result.score, 50)
        self.assertEqual(result.raw_score, 50)
        self.assertEqual(result.coverage, 50)
        self.assertEqual(result.confidence, "low")
        self.assertEqual(set(result.missing_criteria), {"visual", "color", "features"})

    def test_category_color_and_location_match_qualifies_without_other_data(self):
        self.lost.features = self.found.features = ""
        self.lost.description = self.found.description = ""
        self.lost.lost_at = self.found.found_at = None

        result = score_match(self.lost, self.found, None)

        self.assertEqual(result.score, 40)
        self.assertGreaterEqual(result.score, MATCH_THRESHOLD)

    def test_unrelated_category_is_not_a_candidate(self):
        self.found.category = "Anahtar"
        result = score_match(self.lost, self.found, 100)
        self.assertEqual(result.score, 0)
        self.assertFalse(result.matchable)
        self.assertEqual(result.breakdown["category"]["score"], 0)
        self.assertIn("category", result.mismatched_criteria)

    def test_related_categories_receive_centralized_partial_points(self):
        self.found.category = "Çanta"
        self.assertEqual(score_match(self.lost, self.found, None).breakdown["category"]["score"], 8)
        self.lost.category = "Elektronik"
        self.found.category = "Öğrenci Kartı"
        self.assertEqual(score_match(self.lost, self.found, None).breakdown["category"]["score"], 5)

    def test_color_family_and_features_are_independent(self):
        self.lost.color = "Mavi"
        self.found.color = "Lacivert"
        result = score_match(self.lost, self.found, None)
        self.assertEqual(result.breakdown["color"]["score"], 3)
        self.assertNotIn("material", result.breakdown)

    def test_photo_color_is_detected_and_compared_with_text_color(self):
        image = Image.new("RGB", (64, 64), "white")
        for x in range(20, 44):
            for y in range(20, 44):
                image.putpixel((x, y), (220, 20, 30))
        self.assertEqual(dominant_color_name(image), "Kırmızı")
        self.assertEqual(color_compatibility_score("Kırmızı", "Bordo"), 70)
        self.assertEqual(color_compatibility_score("Kırmızı", "Mavi"), 0)

    def test_single_photo_contributes_visual_score_against_reported_color(self):
        with TemporaryDirectory() as directory:
            image = Image.new("RGB", (64, 64), "white")
            for x in range(20, 44):
                for y in range(20, 44):
                    image.putpixel((x, y), (220, 20, 30))
            image.save(f"{directory}/red.jpg")
            service = ImageSimilarityService(Path(directory))
            self.assertEqual(service.compare_names("red.jpg", None, None, "Bordo"), 70)
            self.assertEqual(service.compare_names("red.jpg", None, None, "Mavi"), 0)

    def test_match_creation_uses_single_photo_color_for_visual_criterion(self):
        with TemporaryDirectory() as directory:
            Image.new("RGB", (64, 64), (220, 20, 30)).save(f"{directory}/red.png")
            engine = create_engine("sqlite:///:memory:")
            Base.metadata.create_all(engine)
            with patch("backend.main.image_similarity_service", ImageSimilarityService(Path(directory))):
                with Session(engine) as db:
                    student = User(email="student@test", display_name="Student", password_hash="hash", role="student")
                    staff = User(email="staff@test", display_name="Staff", password_hash="hash", role="security")
                    db.add_all([student, staff])
                    db.flush()
                    lost = LostReport(
                        owner_id=student.id,
                        title="Cüzdan",
                        category="Cüzdan",
                        location="İİBF",
                        lost_at=self.now,
                        image_name="red.png",
                        status="OPEN",
                    )
                    found = FoundItem(
                        created_by=staff.id,
                        title="Cüzdan",
                        category="Cüzdan",
                        color="Bordo",
                        location="İİBF",
                        found_at=self.now,
                        status="ACTIVE",
                    )
                    db.add_all([lost, found])
                    db.flush()

                    add_match_if_eligible(db, lost, found)
                    match = db.scalar(select(Match))
                    result = score_match(lost, found, match.visual_score)
                    self.assertEqual(match.visual_score, 70)
                    self.assertEqual(result.breakdown["visual"]["score"], 28)
                    self.assertTrue(result.breakdown["visual"]["available"])

    def test_algorithm_refresh_recalculates_stored_zero_visual_score(self):
        with TemporaryDirectory() as directory:
            Image.new("RGB", (64, 64), (220, 20, 30)).save(f"{directory}/same.png")
            engine = create_engine("sqlite:///:memory:")
            Base.metadata.create_all(engine)
            with patch("backend.main.image_similarity_service", ImageSimilarityService(Path(directory))):
                with Session(engine) as db:
                    student = User(email="student@test", display_name="Student", password_hash="hash", role="student")
                    staff = User(email="staff@test", display_name="Staff", password_hash="hash", role="security")
                    db.add_all([student, staff])
                    db.flush()
                    lost = LostReport(
                        owner_id=student.id,
                        title="Cüzdan",
                        category="Cüzdan",
                        location="İİBF",
                        lost_at=self.now,
                        image_name="same.png",
                        status="OPEN",
                    )
                    found = FoundItem(
                        created_by=staff.id,
                        title="Cüzdan",
                        category="Cüzdan",
                        location="İİBF",
                        found_at=self.now,
                        image_name="same.png",
                        status="ACTIVE",
                    )
                    db.add_all([lost, found])
                    db.flush()
                    db.add(Match(
                        lost_report_id=lost.id,
                        found_item_id=found.id,
                        score=0,
                        visual_score=0,
                    ))
                    db.add(SystemSetting(key="matching_algorithm_version", value="3"))
                    db.commit()

                    refresh_matching_algorithm(db)
                    match = db.scalar(select(Match))
                    self.assertEqual(match.visual_score, 100)

    def test_location_proximity_tiers(self):
        self.found.faculty = "Mühendislik Fakültesi"
        self.found.location = "Mühendislik B Blok"
        self.assertEqual(score_match(self.lost, self.found, None).breakdown["location"]["score"], 5)

        self.lost.location = "Tınaztepe kütüphane giriş"
        self.found.location = "Tınaztepe kütüphane kat"
        self.assertEqual(score_match(self.lost, self.found, None).breakdown["location"]["score"], 10)

        self.lost.faculty = "Tıp Fakültesi"
        self.lost.location = "İnciraltı"
        self.found.faculty = "İİBF"
        self.found.location = "Tınaztepe"
        self.assertEqual(score_match(self.lost, self.found, None).breakdown["location"]["score"], 0)

    def test_date_bands_use_calendar_days(self):
        expected = {0: 15, 1: 12, 2: 8, 3: 8, 4: 4, 7: 4, 8: 0}
        for days, points in expected.items():
            with self.subTest(days=days):
                self.found.found_at = self.now + timedelta(days=days)
                self.assertEqual(score_match(self.lost, self.found, None).breakdown["time"]["score"], points)

    def test_match_and_confidence_thresholds(self):
        self.assertEqual([match_level(value) for value in (49, 50, 69, 70, 84, 85, 100)],
                         ["weak", "possible", "possible", "strong", "strong", "very_strong", "very_strong"])
        self.assertEqual([confidence_level(value) for value in (0, 69, 70, 89, 90, 100)],
                         ["low", "low", "medium", "medium", "high", "high"])

    def test_identical_images_have_full_similarity(self):
        image = Image.new("RGB", (40, 40), (15, 70, 120))
        self.assertEqual(similarity_from_images(image, image.copy()), 100)

    def test_invalid_upload_is_rejected(self):
        with self.assertRaises(HTTPException) as error:
            inspect_image(b"not an image")
        self.assertEqual(error.exception.status_code, 415)

    def test_student_vitrine_only_shows_active_staff_listings(self):
        engine = create_engine("sqlite:///:memory:")
        Base.metadata.create_all(engine)
        with Session(engine) as db:
            student = User(email="student@test", display_name="Student", password_hash="hash", role="student")
            staff = User(email="staff@test", display_name="Staff", password_hash="hash", role="admin")
            other_staff = User(email="security@test", display_name="Security", password_hash="hash", role="security")
            db.add_all([student, staff, other_staff])
            db.flush()
            db.add_all([
                FoundItem(
                    created_by=staff.id,
                    title="Admin listing",
                    category="Cüzdan",
                    location="Campus",
                    found_at=self.now,
                    status="ACTIVE",
                ),
                FoundItem(
                    created_by=other_staff.id,
                    title="Security listing",
                    category="Cüzdan",
                    location="Campus",
                    found_at=self.now,
                    status="ACTIVE",
                ),
                FoundItem(
                    created_by=staff.id,
                    title="Delivered listing",
                    category="Cüzdan",
                    location="Campus",
                    found_at=self.now,
                    status="DELIVERED",
                ),
            ])
            db.commit()
            visible = get_found_items(student, db)
            self.assertEqual({item["title"] for item in visible}, {"Admin listing", "Security listing"})

    def test_match_upserts_score_and_creates_one_qualified_notification(self):
        engine = create_engine("sqlite:///:memory:")
        Base.metadata.create_all(engine)
        with Session(engine) as db:
            student = User(email="student@test", display_name="Student", password_hash="hash", role="student")
            staff = User(email="staff@test", display_name="Staff", password_hash="hash", role="security")
            db.add_all([student, staff])
            db.flush()
            lost = LostReport(
                owner_id=student.id,
                title="Cüzdan",
                category="Cüzdan",
                color="Siyah",
                material="Deri",
                description="Fermuarlı mavi kartlık",
                faculty="İİBF",
                location="İİBF, zemin kat",
                lost_at=self.now,
                status="OPEN",
            )
            found = FoundItem(
                created_by=staff.id,
                title="Cüzdan",
                category="Cüzdan",
                color="Siyah",
                material="Deri",
                description="Fermuarlı mavi kartlık",
                faculty="İİBF",
                location="İİBF, zemin kat",
                found_at=self.now,
                status="ACTIVE",
            )
            db.add_all([lost, found])
            db.flush()

            add_match_if_eligible(db, lost, found)
            add_match_if_eligible(db, lost, found)
            db.flush()
            match = db.scalar(select(Match))
            self.assertEqual(match.score, 60)
            self.assertEqual(len(db.scalars(select(Match)).all()), 1)
            self.assertEqual(len(db.scalars(select(Notification)).all()), 1)

            found.color = "Beyaz"
            found.material = "Metal"
            found.description = "Kırmızı kumaş desenli"
            found.found_at = self.now + timedelta(days=8)
            add_match_if_eligible(db, lost, found)
            db.commit()
            self.assertEqual(db.scalar(select(Match)).score, 35)
            self.assertEqual(len(db.scalars(select(Match)).all()), 1)
            self.assertEqual(len(db.scalars(select(Notification)).all()), 1)

            self.assertEqual(get_notifications(student, db), [])
            self.assertEqual(mark_notifications_read(student, db)["updated"], 1)
            self.assertEqual(len(get_matches(student, db)), 0)
            match.score = MATCH_THRESHOLD - 1
            db.flush()
            self.assertEqual(get_matches(student, db), [])
            self.assertEqual(get_notifications(student, db), [])

    def test_matching_category_color_and_location_is_visible_at_threshold(self):
        engine = create_engine("sqlite:///:memory:")
        Base.metadata.create_all(engine)
        with Session(engine) as db:
            student = User(email="student@test", display_name="Student", password_hash="hash", role="student")
            staff = User(email="staff@test", display_name="Staff", password_hash="hash", role="security")
            db.add_all([student, staff])
            db.flush()
            lost = LostReport(
                owner_id=student.id,
                title="Cüzdan",
                category="Cüzdan",
                color="Siyah",
                location="İİBF, zemin kat",
                faculty="İİBF",
                lost_at=self.now,
                status="OPEN",
            )
            found = FoundItem(
                created_by=staff.id,
                title="Cüzdan",
                category="Cüzdan",
                color="Siyah",
                location="İİBF, zemin kat",
                faculty="İİBF",
                found_at=self.now + timedelta(days=8),
                status="ACTIVE",
            )
            db.add_all([lost, found])
            db.flush()

            add_match_if_eligible(db, lost, found)

            self.assertEqual(db.scalar(select(Match)).score, MATCH_THRESHOLD)
            self.assertEqual(len(get_matches(student, db)), 1)
            self.assertEqual(len(get_notifications(student, db)), 1)

    def test_weak_candidate_is_stored_without_notification_then_notifies_once_when_qualified(self):
        engine = create_engine("sqlite:///:memory:")
        Base.metadata.create_all(engine)
        with Session(engine) as db:
            student = User(email="student@test", display_name="Student", password_hash="hash", role="student")
            staff = User(email="staff@test", display_name="Staff", password_hash="hash", role="security")
            db.add_all([student, staff])
            db.flush()
            lost = LostReport(
                owner_id=student.id, title="Cüzdan", category="Cüzdan", color="Siyah",
                material="Deri", description="Fermuarlı", faculty="İİBF", location="İİBF",
                lost_at=self.now, status="OPEN",
            )
            found = FoundItem(
                created_by=staff.id, title="Cüzdan", category="Cüzdan", color="Beyaz",
                material="Metal", description="Desenli", faculty="Tıp Fakültesi",
                location="İnciraltı", found_at=self.now + timedelta(days=8), status="ACTIVE",
            )
            db.add_all([lost, found])
            db.flush()

            add_match_if_eligible(db, lost, found)
            match = db.scalar(select(Match))
            self.assertLess(match.score, 50)
            self.assertEqual(db.scalars(select(Notification)).all(), [])

            found.color = lost.color
            found.material = lost.material
            found.description = lost.description
            found.faculty = lost.faculty
            found.location = lost.location
            found.found_at = lost.lost_at
            add_match_if_eligible(db, lost, found)
            add_match_if_eligible(db, lost, found)
            self.assertEqual(match.score, 60)
            self.assertEqual(len(db.scalars(select(Notification)).all()), 1)

    def test_student_threshold_and_security_ownership_filter(self):
        engine = create_engine("sqlite:///:memory:")
        Base.metadata.create_all(engine)
        with Session(engine) as db:
            student = User(email="student@test", display_name="Student", password_hash="hash", role="student")
            security_a = User(email="security-a@test", display_name="Security A", password_hash="hash", role="security")
            security_b = User(email="security-b@test", display_name="Security B", password_hash="hash", role="security")
            db.add_all([student, security_a, security_b])
            db.flush()
            lost = LostReport(
                owner_id=student.id, title="Cüzdan", category="Cüzdan", location="İİBF",
                lost_at=self.now, status="OPEN",
            )
            found_a = FoundItem(
                created_by=security_a.id, title="Found A", category="Cüzdan", location="İİBF",
                found_at=self.now, status="ACTIVE",
            )
            found_b = FoundItem(
                created_by=security_b.id, title="Found B", category="Cüzdan", location="İİBF",
                found_at=self.now, status="ACTIVE",
            )
            db.add_all([lost, found_a, found_b])
            db.flush()
            db.add_all([
                Match(lost_report_id=lost.id, found_item_id=found_a.id, score=60, visual_score=None),
                Match(lost_report_id=lost.id, found_item_id=found_b.id, score=MATCH_THRESHOLD - 1, visual_score=None),
            ])
            db.commit()
            self.assertEqual([row["found_title"] for row in get_matches(student, db)], ["Found A"])
            self.assertEqual([row["found_title"] for row in get_all_matches(security_a, db)], ["Found A"])

    def test_owner_can_delete_open_lost_and_active_found_listings(self):
        engine = create_engine("sqlite:///:memory:")
        Base.metadata.create_all(engine)
        with Session(engine) as db:
            student = User(email="student@test", display_name="Student", password_hash="hash", role="student")
            staff = User(email="staff@test", display_name="Staff", password_hash="hash", role="security")
            other_student = User(email="other@test", display_name="Other", password_hash="hash", role="student")
            db.add_all([student, staff, other_student])
            db.flush()
            lost = LostReport(
                owner_id=student.id, title="Cüzdan", category="Cüzdan",
                location="İİBF", lost_at=self.now, status="OPEN",
            )
            found = FoundItem(
                created_by=staff.id, title="Cüzdan", category="Cüzdan",
                location="İİBF", found_at=self.now, status="ACTIVE",
            )
            db.add_all([lost, found])
            db.flush()
            match = Match(
                lost_report_id=lost.id, found_item_id=found.id, score=60, visual_score=None,
            )
            db.add(match)
            db.flush()
            db.add(Notification(student_id=student.id, match_id=match.id))
            db.commit()

            with self.assertRaises(HTTPException) as error:
                delete_lost_report(lost.id, other_student, db)
            self.assertEqual(error.exception.status_code, 404)
            delete_lost_report(lost.id, student, db)
            self.assertEqual(lost.status, "DELETED")
            self.assertEqual(get_lost_reports(student, db), [])
            self.assertEqual(db.scalars(select(Notification)).all(), [])

            with self.assertRaises(HTTPException) as error:
                delete_found_item(found.id, other_student, db)
            self.assertEqual(error.exception.status_code, 404)
            delete_found_item(found.id, staff, db)
            self.assertEqual(found.status, "DELETED")
            self.assertEqual(get_found_items(student, db), [])

            with self.assertRaises(HTTPException) as error:
                delete_found_item(found.id, staff, db)
            self.assertEqual(error.exception.status_code, 409)

    def test_student_can_claim_found_item_without_creating_a_public_lost_report(self):
        engine = create_engine("sqlite:///:memory:")
        Base.metadata.create_all(engine)
        with Session(engine) as db:
            student = User(email="student@test", display_name="Student", password_hash="hash", role="student")
            staff = User(email="staff@test", display_name="Staff", password_hash="hash", role="security")
            db.add_all([student, staff])
            db.flush()
            found = FoundItem(
                created_by=staff.id,
                title="Beyaz cüzdan",
                category="Cüzdan",
                color="Beyaz",
                location="İİBF",
                found_at=self.now,
                status="ACTIVE",
            )
            db.add(found)
            db.commit()
            db.refresh(found)

            response = create_found_item_claim(found.id, student, db)
            claim = db.get(Claim, response["data"]["id"])
            lost = db.get(LostReport, db.get(Match, claim.match_id).lost_report_id)
            self.assertEqual(found.status, "CLAIMED")
            self.assertTrue(lost.claim_only)
            self.assertEqual(lost.status, "CLAIM_PENDING")
            self.assertEqual(get_lost_reports(student, db), [])
            self.assertEqual(response["data"]["delivery_code"], claim.delivery_code)
            self.assertEqual(response["data"]["found"]["title"], found.title)

            cancel_claim(claim.id, student, db)
            self.assertEqual(found.status, "ACTIVE")
            self.assertEqual(lost.status, "DELETED")

            second_claim = create_found_item_claim(found.id, student, db)
            delivery = verify_delivery(
                DeliveryVerification(delivery_code=second_claim["data"]["delivery_code"]),
                staff,
                db,
            )
            self.assertEqual(delivery["data"]["status"], "DELIVERED")
            self.assertEqual(delivery["data"]["found"]["image_url"], None)
            self.assertEqual(found.status, "DELIVERED")
            self.assertEqual(get_lost_reports(student, db), [])

    def test_category_mismatch_does_not_persist_a_candidate(self):
        engine = create_engine("sqlite:///:memory:")
        Base.metadata.create_all(engine)
        with Session(engine) as db:
            student = User(email="student@test", display_name="Student", password_hash="hash", role="student")
            staff = User(email="staff@test", display_name="Staff", password_hash="hash", role="security")
            db.add_all([student, staff])
            db.flush()
            lost = LostReport(
                owner_id=student.id, title="Cüzdan", category="Cüzdan", location="İİBF",
                lost_at=self.now, status="OPEN",
            )
            found = FoundItem(
                created_by=staff.id, title="Anahtar", category="Anahtar", location="İİBF",
                found_at=self.now, status="ACTIVE",
            )
            db.add_all([lost, found])
            db.flush()
            add_match_if_eligible(db, lost, found)
            self.assertEqual(len(db.scalars(select(Match)).all()), 0)

    def test_existing_database_gets_material_columns(self):
        engine = create_engine("sqlite:///:memory:")
        with engine.begin() as connection:
            connection.exec_driver_sql("CREATE TABLE lost_reports (id INTEGER PRIMARY KEY)")
            connection.exec_driver_sql("CREATE TABLE found_items (id INTEGER PRIMARY KEY)")
        migrate_schema(engine)
        self.assertIn("material", {column["name"] for column in inspect(engine).get_columns("lost_reports")})
        self.assertIn("claim_only", {column["name"] for column in inspect(engine).get_columns("lost_reports")})
        self.assertIn("material", {column["name"] for column in inspect(engine).get_columns("found_items")})

    def test_empty_legacy_turkish_schema_is_recreated_without_admin_table(self):
        engine = create_engine("sqlite:///:memory:")
        with engine.begin() as connection:
            connection.exec_driver_sql("CREATE TABLE ogrenciler (id INTEGER PRIMARY KEY)")
            connection.exec_driver_sql("CREATE TABLE yoneticiler (id INTEGER PRIMARY KEY)")
            connection.exec_driver_sql("CREATE TABLE guvenlik_personeli (id INTEGER PRIMARY KEY)")

        migrate_schema(engine, Base.metadata)

        self.assertEqual(set(inspect(engine).get_table_names()), set(Base.metadata.tables))

    def test_legacy_turkish_schema_with_data_is_not_dropped(self):
        engine = create_engine("sqlite:///:memory:")
        with engine.begin() as connection:
            connection.exec_driver_sql("CREATE TABLE yoneticiler (id INTEGER PRIMARY KEY)")
            connection.exec_driver_sql("INSERT INTO yoneticiler VALUES (1)")

        with self.assertRaisesRegex(RuntimeError, "veri içeren tablolar"):
            migrate_schema(engine, Base.metadata)

        with engine.connect() as connection:
            self.assertEqual(connection.exec_driver_sql("SELECT COUNT(*) FROM yoneticiler").scalar_one(), 1)


if __name__ == "__main__":
    unittest.main()
