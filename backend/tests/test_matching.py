import unittest
from datetime import datetime, timedelta, timezone
from types import SimpleNamespace

from fastapi import HTTPException
from PIL import Image
from sqlalchemy import create_engine, inspect, select
from sqlalchemy.orm import Session

from backend.main import (
    Base,
    FoundItem,
    LostReport,
    Match,
    Notification,
    User,
    add_match_if_eligible,
    get_all_matches,
    get_found_items,
    get_matches,
    get_notifications,
    inspect_image,
    mark_notifications_read,
    similarity_from_images,
)
from backend.matching import (
    WEIGHTS,
    confidence_level,
    match_level,
    score_match,
)
from backend.migrations import migrate_schema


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
        self.assertEqual(result.breakdown["visual"]["score"], 35)
        self.assertEqual(result.breakdown["color"]["score"], 5)
        self.assertEqual(result.breakdown["material"]["score"], 5)
        self.assertEqual(result.breakdown["features"]["score"], 5)
        self.assertEqual(result.breakdown["location"]["score"], 15)
        self.assertEqual(result.breakdown["time"]["score"], 15)
        self.assertEqual(result.level, "very_strong")
        self.assertEqual(result.confidence, "high")

    def test_missing_criteria_are_normalized_and_lower_confidence(self):
        self.lost.color = ""
        self.found.color = ""
        self.lost.material = ""
        self.found.material = ""
        self.lost.features = ""
        self.found.features = ""
        result = score_match(self.lost, self.found, None)
        self.assertEqual(result.score, 100)
        self.assertEqual(result.raw_score, 50)
        self.assertEqual(result.coverage, 50)
        self.assertEqual(result.confidence, "low")
        self.assertEqual(set(result.missing_criteria), {"visual", "color", "material", "features"})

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

    def test_color_family_and_material_feature_comparisons_are_independent(self):
        self.lost.color = "Mavi"
        self.found.color = "Lacivert"
        result = score_match(self.lost, self.found, None)
        self.assertEqual(result.breakdown["color"]["score"], 3)
        self.found.material = "Metal"
        self.assertEqual(score_match(self.lost, self.found, None).breakdown["material"]["score"], 0)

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
            self.assertEqual(match.score, 100)
            self.assertEqual(len(db.scalars(select(Match)).all()), 1)
            self.assertEqual(len(db.scalars(select(Notification)).all()), 1)

            found.color = "Beyaz"
            found.material = "Metal"
            found.description = "Kırmızı kumaş desenli"
            found.found_at = self.now + timedelta(days=8)
            add_match_if_eligible(db, lost, found)
            db.commit()
            self.assertEqual(db.scalar(select(Match)).score, 54)
            self.assertEqual(len(db.scalars(select(Match)).all()), 1)
            self.assertEqual(len(db.scalars(select(Notification)).all()), 1)

            notification = get_notifications(student, db)[0]
            self.assertEqual(notification["match"]["score"], 54)
            self.assertEqual(mark_notifications_read(student, db)["updated"], 1)
            self.assertEqual(len(get_matches(student, db)), 1)
            match.score = 49
            db.flush()
            self.assertEqual(get_matches(student, db), [])
            self.assertEqual(get_notifications(student, db), [])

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
            self.assertEqual(match.score, 100)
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
                Match(lost_report_id=lost.id, found_item_id=found_a.id, score=50, visual_score=None),
                Match(lost_report_id=lost.id, found_item_id=found_b.id, score=49, visual_score=None),
            ])
            db.commit()
            self.assertEqual([row["found_title"] for row in get_matches(student, db)], ["Found A"])
            self.assertEqual([row["found_title"] for row in get_all_matches(security_a, db)], ["Found A"])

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
        self.assertIn("material", {column["name"] for column in inspect(engine).get_columns("found_items")})


if __name__ == "__main__":
    unittest.main()
