from __future__ import annotations

import re
import unicodedata
from dataclasses import dataclass
from datetime import datetime, timezone
from zoneinfo import ZoneInfo


MATCHING_ALGORITHM_VERSION = 2
WEIGHTS = {
    "visual": 35,
    "category": 20,
    "color": 5,
    "material": 5,
    "features": 5,
    "location": 15,
    "time": 15,
}

RELATED_CATEGORY_SCORES = {
    frozenset(("cuzdan", "canta")): 8,
    frozenset(("elektronik", "ogrenci karti")): 5,
    frozenset(("giyim", "canta")): 5,
}

COLOR_FAMILIES = {
    "blue": frozenset(("mavi", "lacivert")),
    "red": frozenset(("kirmizi", "bordo")),
}

FACULTY_CAMPUS = {
    "iibf": "tinaztepe",
    "iktisadi ve idari bilimler fakultesi": "tinaztepe",
    "muhendislik fakultesi": "tinaztepe",
    "edebiyat fakultesi": "tinaztepe",
    "merkez kampus": "tinaztepe",
    "merkez kutuphane": "tinaztepe",
    "tip fakultesi": "inciralti",
}
CAMPUS_ALIASES = {
    "tinaztepe": frozenset(("tinaztepe",)),
    "inciralti": frozenset(("inciralti",)),
}
_STOP_WORDS = frozenset(("ve", "ile", "kat", "giris", "cikis", "kampus", "fakultesi"))
_TURKEY = ZoneInfo("Europe/Istanbul")


@dataclass(frozen=True)
class MatchScore:
    score: int
    raw_score: int
    coverage: int
    confidence: str
    level: str
    breakdown: dict[str, dict[str, int | bool | str]]
    missing_criteria: list[str]
    mismatched_criteria: list[str]
    matched_criteria: list[str]
    matchable: bool


def normalize_text(value: str | None) -> str:
    normalized = unicodedata.normalize("NFKD", (value or "").casefold())
    normalized = "".join(char for char in normalized if not unicodedata.combining(char))
    return " ".join(normalized.replace("ı", "i").split())


def _words(value: str | None) -> set[str]:
    return {
        word for word in re.findall(r"[a-z0-9]+", normalize_text(value))
        if len(word) > 2 and word not in _STOP_WORDS
    }


def _criterion(score: int, maximum: int, available: bool, status: str) -> dict[str, int | bool | str]:
    return {"score": score, "max": maximum, "available": available, "status": status}


def _text_similarity(left: str | None, right: str | None) -> int:
    left_words = _words(left)
    right_words = _words(right)
    if not left_words or not right_words:
        return 0
    overlap = len(left_words & right_words) / min(len(left_words), len(right_words))
    return round(5 * min(1.0, overlap))


def _category_score(left: str | None, right: str | None) -> tuple[int, bool, str]:
    left_category = normalize_text(left)
    right_category = normalize_text(right)
    if not left_category or not right_category:
        return 0, False, "missing"
    if left_category == right_category:
        return WEIGHTS["category"], True, "matched"
    related_score = RELATED_CATEGORY_SCORES.get(frozenset((left_category, right_category)))
    if related_score is not None:
        return related_score, True, "partial"
    return 0, False, "mismatch"


def _color_score(left: str | None, right: str | None) -> tuple[int, bool, str]:
    left_color = normalize_text(left)
    right_color = normalize_text(right)
    if not left_color or not right_color:
        return 0, False, "missing"
    if left_color == right_color:
        return WEIGHTS["color"], True, "matched"
    for family in COLOR_FAMILIES.values():
        if left_color in family and right_color in family:
            return 3, True, "partial"
    return 0, True, "mismatch"


def _campus(faculty: str | None, location: str | None) -> str | None:
    normalized_faculty = normalize_text(faculty)
    if normalized_faculty in FACULTY_CAMPUS:
        return FACULTY_CAMPUS[normalized_faculty]
    normalized_location = normalize_text(location)
    for campus, aliases in CAMPUS_ALIASES.items():
        if any(alias in normalized_location for alias in aliases):
            return campus
    return None


def _location_score(
    left_faculty: str | None,
    left_location: str | None,
    right_faculty: str | None,
    right_location: str | None,
) -> tuple[int, bool, str]:
    left_faculty_text = normalize_text(left_faculty)
    right_faculty_text = normalize_text(right_faculty)
    left_location_text = normalize_text(left_location)
    right_location_text = normalize_text(right_location)
    if not any((left_faculty_text, left_location_text)) or not any((right_faculty_text, right_location_text)):
        return 0, False, "missing"
    if (
        (left_faculty_text and left_faculty_text == right_faculty_text)
        or (left_location_text and left_location_text == right_location_text)
    ):
        return WEIGHTS["location"], True, "matched"

    left_campus = _campus(left_faculty, left_location)
    right_campus = _campus(right_faculty, right_location)
    if left_campus and right_campus:
        if left_campus != right_campus:
            return 0, True, "mismatch"
        left_words = _words(left_location)
        right_words = _words(right_location)
        if left_words & right_words:
            return 10, True, "partial"
        return 5, True, "partial"

    left_words = _words(left_location)
    right_words = _words(right_location)
    if left_words and right_words and left_words & right_words:
        return 10, True, "partial"
    return 0, False, "missing"


def _as_local_date(value: datetime | None):
    if value is None:
        return None
    aware = value.replace(tzinfo=timezone.utc) if value.tzinfo is None else value
    return aware.astimezone(_TURKEY).date()


def _time_score(left: datetime | None, right: datetime | None) -> tuple[int, bool, str]:
    left_date = _as_local_date(left)
    right_date = _as_local_date(right)
    if left_date is None or right_date is None:
        return 0, False, "missing"
    day_difference = abs((left_date - right_date).days)
    if day_difference == 0:
        return 15, True, "matched"
    if day_difference == 1:
        return 12, True, "partial"
    if day_difference <= 3:
        return 8, True, "partial"
    if day_difference <= 7:
        return 4, True, "partial"
    return 0, True, "mismatch"


def match_level(score: int) -> str:
    if score >= 85:
        return "very_strong"
    if score >= 70:
        return "strong"
    if score >= 50:
        return "possible"
    return "weak"


def confidence_level(coverage: int) -> str:
    if coverage < 70:
        return "low"
    if coverage < 90:
        return "medium"
    return "high"


def score_match(
    lost: object,
    found: object,
    visual_score: int | None,
) -> MatchScore:
    category_points, category_compatible, category_status = _category_score(
        getattr(lost, "category", None), getattr(found, "category", None)
    )
    visual_available = visual_score is not None
    visual_points = (
        round(max(0, min(100, visual_score)) * WEIGHTS["visual"] / 100)
        if visual_available else 0
    )
    color_points, color_available, color_status = _color_score(
        getattr(lost, "color", None), getattr(found, "color", None)
    )
    material_left = getattr(lost, "material", None)
    material_right = getattr(found, "material", None)
    material_available = bool(normalize_text(material_left) and normalize_text(material_right))
    material_points = _text_similarity(material_left, material_right) if material_available else 0
    features_left = getattr(lost, "features", None) or getattr(lost, "description", None)
    features_right = getattr(found, "features", None) or getattr(found, "description", None)
    features_available = bool(normalize_text(features_left) and normalize_text(features_right))
    features_points = _text_similarity(features_left, features_right) if features_available else 0
    location_points, location_available, location_status = _location_score(
        getattr(lost, "faculty", None),
        getattr(lost, "location", None),
        getattr(found, "faculty", None),
        getattr(found, "location", None),
    )
    time_points, time_available, time_status = _time_score(
        getattr(lost, "lost_at", None), getattr(found, "found_at", None)
    )

    breakdown = {
        "visual": _criterion(
            visual_points, WEIGHTS["visual"], visual_available,
            "missing" if not visual_available else "matched" if visual_points == WEIGHTS["visual"] else "partial" if visual_points else "mismatch",
        ),
        "category": _criterion(
            category_points,
            WEIGHTS["category"],
            category_status != "missing",
            category_status,
        ),
        "color": _criterion(color_points, WEIGHTS["color"], color_available, color_status),
        "material": _criterion(
            material_points, WEIGHTS["material"], material_available,
            "missing" if not material_available else "matched" if material_points == WEIGHTS["material"] else "partial" if material_points else "mismatch",
        ),
        "features": _criterion(
            features_points, WEIGHTS["features"], features_available,
            "missing" if not features_available else "matched" if features_points == WEIGHTS["features"] else "partial" if features_points else "mismatch",
        ),
        "location": _criterion(location_points, WEIGHTS["location"], location_available, location_status),
        "time": _criterion(time_points, WEIGHTS["time"], time_available, time_status),
    }

    raw_score = sum(int(item["score"]) for item in breakdown.values())
    available_weight = sum(int(item["max"]) for item in breakdown.values() if item["available"])
    coverage = round(available_weight)
    normalized_score = round(raw_score * 100 / available_weight) if available_weight else 0
    score = normalized_score if category_compatible else 0
    confidence = confidence_level(coverage)
    level = match_level(score)
    missing = [key for key, item in breakdown.items() if not item["available"]]
    mismatched = [
        key for key, item in breakdown.items()
        if item["available"] and item["status"] == "mismatch"
    ]
    matched = [
        key for key, item in breakdown.items()
        if item["available"] and item["status"] == "matched"
    ]

    return MatchScore(
        score=score,
        raw_score=raw_score,
        coverage=coverage,
        confidence=confidence,
        level=level,
        breakdown=breakdown,
        missing_criteria=missing,
        mismatched_criteria=mismatched,
        matched_criteria=matched,
        matchable=category_compatible,
    )


def calculate_score_breakdown(
    lost: object,
    found: object,
    visual_score: int | None,
) -> dict[str, dict[str, int | bool | str]]:
    return score_match(lost, found, visual_score).breakdown


def calculate_score(lost: object, found: object, visual_score: int | None) -> int:
    return score_match(lost, found, visual_score).score
