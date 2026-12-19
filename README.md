# DEÜ Kayıp-Buluntu Eşya Sistemi

Dokuz Eylül Üniversitesi kampüslerinde kayıp ve bulunan eşyaları kaydetmek, olası eşleşmeleri öğrencilere göstermek ve teslim sürecini takip etmek için geliştirilen web uygulaması.

## Arayüz demosu

Web arayüzü HTML, CSS ve vanilla JavaScript ile hazırlanmıştır. Varsayılan olarak demo hesapları ve ilan/talep verileri tarayıcının `localStorage` alanında saklanır. Gerçek FastAPI servisini kullanmak için `frontend/index.html` dosyasındaki `deu-api-base` meta etiketinin `content` değerini API adresine ayarlayın (aynı origin için ör. `/`). Oturum çereziyle kimlik doğrulama kullanılır; çapraz origin kurulumlarda API'nin credentials destekli CORS ayarları gerekir. Tarayıcı verilerini temizlemek demo kayıtlarını ve oturumu sıfırlar.

Giriş ekranındaki DEÜ logosu `frontend/assets/deu-logo.png` dosyasında yer alır; kaynak, kullanıcı tarafından sağlanan https://www.freelogovectors.net/wp-content/uploads/2020/03/Dokuz_Eylul_Universitesi_Logo.png bağlantısıdır.

- Öğrenci: `deniz.yilmaz@ogr.deu.edu.tr` / `DEUdemo2026!`
- Güvenlik: `guvenlik` / `DEUdemo2026!`

## Özellikler

- Öğrenci ve güvenlik panelleri, örnek hesaplarla yerel demo olarak kullanılabilir.
- Öğrenci ilanları yalnızca ilanı açan öğrencinin panelinde görünür; ortak vitrinde güvenlikçe girilen aktif buluntular listelenir.
- Kategori, fakülte, tarih ve arama filtreleri; fotoğraf önizlemesi; bildirim ve olası eşleşme ekranları bulunur.
- Öğrenci, bulunan eşyanın detayından kayıp ilanı oluşturmadan doğrudan teslim talebi gönderebilir veya mevcut eşleşmeyi kullanabilir; güvenlik tek kullanımlık `DEU-XXXX` kodunu doğrulayarak teslimi tamamlayabilir.
- Eşleşme puanlaması görsel (40), kategori (20), renk (5), ayırt edici özellik (5), konum (15) ve tarih/saat (15) kriterlerini kullanır; malzeme eşleşme puanına katılmaz. Fotoğraf yoksa görsel puanı eksik kalır. İki fotoğraf varsa görseller karşılaştırılır; tek fotoğraf varsa, görselden tahmin edilen baskın renk diğer ilanın rengiyle karşılaştırılır. Eksik kriterler puana katkı yapmaz ve skor normalize edilmez; veri kapsamı/güvenilirliği ayrıca gösterilir.
- Eşleşme seviyeleri: %85-100 çok güçlü, %70-84 güçlü, %50-69 olası, %0-49 zayıf. Veri kapsamı %70'in altındaysa güvenilirlik düşük, %70-89 arasındaysa orta, %90 ve üzerindeyse yüksektir.
- Uyumlu kategorilerin eşleşmeleri veritabanında güncellenir; öğrenciye ve güvenlik eşleşme listesine yalnızca 60 ve üzeri puanlı çiftler sunulur. Aynı buluntu ilanı birden fazla kayıp ilanıyla eşleşebilir. Bildirimler FastAPI modunda kalıcıdır.
- Öğrenci açık kayıp ilanını, güvenlik kendi aktif buluntu ilanını silebilir. Silinen kayıtlar geçmiş teslim/eşleşme kayıtlarını korumak için soft-delete edilir; teslim sürecindeki ilanlar silinemez.

## Yerel geliştirme (Windows)

```powershell
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
$env:DATABASE_URL = "sqlite:///./backend/deu_kayip_esya.db"
$env:ADMIN_EMAIL = "admin@example.test"
$env:ADMIN_PASSWORD = "yerel-gelistirme-icin-guclu-sifre"
uvicorn backend.main:app --reload
```

Tarayıcıda `http://127.0.0.1:8000` adresini açın. İlk başlangıçta yönetici/güvenlik hesabı oluşturulur ve bu hesap ortak personel panelini kullanır. SQLite yerel geliştirme için varsayılandır. PostgreSQL kullanmak için `DATABASE_URL` değerini `postgresql+psycopg://kullanici:sifre@localhost:5432/deu_kayip_esya` olarak ayarlayın. `UPLOAD_DIR` yüklenen görsellerin saklanacağı dizini, `COOKIE_SECURE=true` ise HTTPS ortamında güvenli python3 -m http.server 5500 --directory frontendpython3 -m http.server 5500 --directory frontendpython3 -m http.server 5500 --directory frontendoturum çerezini etkinleştirir.

## Önemli sınırlar

Bu sürüm proje/demo amaçlıdır; `@ogr.deu.edu.tr` uzantısını kontrol eder ancak DEÜ kimlik sağlayıcısı üzerinden e-posta veya kimlik doğrulaması yapmaz. Gerçek kullanıma açılmadan önce üniversitenin kimlik sağlayıcısıyla entegrasyon, HTTPS, PostgreSQL yedekleme ve kurumun güvenlik/gizlilik gereksinimleri tamamlanmalıdır.

Görsel puanı harici servis veya eğitilmiş model değil, değiştirilebilir sunucu servisi içinde çalışan renk histogramı ve dHash benzerliğiyle hesaplanır; tek fotoğrafta baskın renk yaklaşık olarak tahmin edilir. Bu yöntem nesne tanıma yapmaz. Benzer görsel, eşyanın aynı veya sahibinin kim olduğunu kanıtlamaz; eşleşme puanı da yalnızca inceleme önerisidir.

## Git çalışma kuralı

- `main` dalına doğrudan push yapılmaz.
- Her görev için `feat/gorev-adi` dalı açılır ve tamamlandığında `dev` dalına Pull Request gönderilir.
