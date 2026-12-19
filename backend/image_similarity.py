from pathlib import Path

from PIL import Image


class ImageSimilarityError(Exception):
    pass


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

    def compare_names(self, left_name: str | None, right_name: str | None) -> int | None:
        if not left_name or not right_name:
            return None
        left_path = (self.upload_dir / left_name).resolve()
        right_path = (self.upload_dir / right_name).resolve()
        if left_path.parent != self.upload_dir or right_path.parent != self.upload_dir:
            raise ImageSimilarityError("Kayıtlı görsel yolu geçersiz.")
        try:
            with Image.open(left_path) as left, Image.open(right_path) as right:
                return similarity_from_images(left, right)
        except OSError as error:
            raise ImageSimilarityError("Kayıtlı görsel okunamadı.") from error
