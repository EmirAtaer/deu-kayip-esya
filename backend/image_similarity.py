import colorsys
import unicodedata
from pathlib import Path

from PIL import Image


class ImageSimilarityError(Exception):
    pass


_RELATED_COLORS = {
    frozenset(("mavi", "lacivert")),
    frozenset(("kirmizi", "bordo")),
}


def _normalize_color(value: str | None) -> str:
    normalized = unicodedata.normalize("NFKD", (value or "").casefold())
    return "".join(char for char in normalized if not unicodedata.combining(char)).replace("ı", "i").strip()


def color_compatibility_score(left: str | None, right: str | None) -> int | None:
    left_color = _normalize_color(left)
    right_color = _normalize_color(right)
    if not left_color or not right_color:
        return None
    if left_color == right_color:
        return 100
    if frozenset((left_color, right_color)) in _RELATED_COLORS:
        return 70
    return 0


def dominant_color_name(image: Image.Image) -> str:
    sample = image.convert("RGB")
    sample.thumbnail((64, 64))
    colors: dict[str, int] = {}
    chromatic_pixels = 0
    neutral_colors: dict[str, int] = {}

    for red, green, blue in sample.getdata():
        hue, saturation, brightness = colorsys.rgb_to_hsv(red / 255, green / 255, blue / 255)
        if saturation < 0.18:
            neutral = "Siyah" if brightness < 0.18 else "Beyaz" if brightness > 0.86 else "Gri"
            neutral_colors[neutral] = neutral_colors.get(neutral, 0) + 1
            continue

        chromatic_pixels += 1
        degrees = hue * 360
        if brightness < 0.55 and 15 <= degrees < 45:
            color = "Kahverengi"
        elif degrees < 15 or degrees >= 345:
            color = "Kırmızı"
        elif degrees < 40:
            color = "Turuncu"
        elif degrees < 65:
            color = "Sarı"
        elif degrees < 165:
            color = "Yeşil"
        elif degrees < 255:
            color = "Mavi"
        elif degrees < 290:
            color = "Mor"
        else:
            color = "Pembe"
        colors[color] = colors.get(color, 0) + 1

    if chromatic_pixels >= sum(neutral_colors.values()) * 0.05:
        return max(colors, key=colors.get)
    return max(neutral_colors, key=neutral_colors.get) if neutral_colors else "Gri"


def similarity_from_images(left: Image.Image, right: Image.Image) -> int:
    left = left.convert("RGB")
    right = right.convert("RGB")
    left_hist = left.resize((128, 128)).histogram()
    right_hist = right.resize((128, 128)).histogram()
    histogram_intersection = sum(min(a, b) for a, b in zip(left_hist, right_hist)) / max(
        sum(left_hist), sum(right_hist), 1
    )

    def difference_hash(image: Image.Image) -> int:
        pixels = list(image.convert("L").resize((9, 8)).getdata())
        result = 0
        for row in range(8):
            for column in range(8):
                result = (result << 1) | int(pixels[row * 9 + column] > pixels[row * 9 + column + 1])
        return result

    left_hash, right_hash = difference_hash(left), difference_hash(right)
    hamming_distance = (left_hash ^ right_hash).bit_count()
    hash_similarity = 1 - hamming_distance / 64
    return round(max(0, min(100, (0.55 * hash_similarity + 0.45 * histogram_intersection) * 100)))


class ImageSimilarityService:
    def __init__(self, upload_dir: Path):
        self.upload_dir = upload_dir.resolve()

    def _image_path(self, name: str) -> Path:
        path = (self.upload_dir / name).resolve()
        if path.parent != self.upload_dir:
            raise ImageSimilarityError("Kayıtlı görsel yolu geçersiz.")
        return path

    def color_name(self, name: str | None) -> str | None:
        if not name:
            return None
        try:
            with Image.open(self._image_path(name)) as image:
                return dominant_color_name(image)
        except OSError as error:
            raise ImageSimilarityError("Kayıtlı görsel okunamadı.") from error

    def compare_names(
        self,
        left_name: str | None,
        right_name: str | None,
        left_color: str | None = None,
        right_color: str | None = None,
    ) -> int | None:
        if not left_name and not right_name:
            return None
        if left_name and right_name:
            try:
                with Image.open(self._image_path(left_name)) as left, Image.open(self._image_path(right_name)) as right:
                    return similarity_from_images(left, right)
            except OSError as error:
                raise ImageSimilarityError("Kayıtlı görsel okunamadı.") from error
        if left_name:
            return color_compatibility_score(self.color_name(left_name), right_color)
        return color_compatibility_score(left_color, self.color_name(right_name))
