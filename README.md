# DEÜ Kayıp-Buluntu Eşya Sistemi

Dokuz Eylül Üniversitesi kampüslerinde kayıp ve bulunan eşyaları kaydetmek, olası eşleşmeleri öğrencilere göstermek ve teslim sürecini takip etmek için geliştirilen web uygulaması.

## Giriş ve hesaplar

Web arayüzü HTML, CSS ve vanilla JavaScript ile hazırlanmıştır. Giriş ve öğrenci kaydı MySQL destekli FastAPI servisini kullanır; oturum çereziyle kimlik doğrulama yapılır. Öğrenciler yalnızca `@ogr.deu.edu.tr` adresiyle kayıt olabilir. Güvenlik hesapları herkese açık kayıt ekranından oluşturulmaz; yetkili hesaplar önceden sisteme eklenir. Demo giriş bilgisi sunulmaz.

Giriş ekranındaki DEÜ logosu `frontend/assets/deu-logo.png` dosyasında yer alır; kaynak, kullanıcı tarafından sağlanan https://www.freelogovectors.net/wp-content/uploads/2020/03/Dokuz_Eylul_Universitesi_Logo.png bağlantısıdır.

## Özellikler

- Öğrenci kendi hesabını oluşturabilir; güvenlik paneline yalnızca önceden oluşturulmuş hesaplar giriş yapabilir.
- Öğrenci ilanları yalnızca ilanı açan öğrencinin panelinde görünür; ortak vitrinde güvenlikçe girilen aktif buluntular listelenir.
- Kategori, fakülte, tarih ve arama filtreleri; fotoğraf önizlemesi; bildirim ve olası eşleşme ekranları bulunur.
- Öğrenci, bulunan eşyanın detayından kayıp ilanı oluşturmadan doğrudan teslim talebi gönderebilir veya mevcut eşleşmeyi kullanabilir; güvenlik tek kullanımlık `DEU-XXXX` kodunu doğrulayarak teslimi tamamlayabilir.
- Eşleşme puanlaması görsel (40), kategori (20), renk (5), ayırt edici özellik (5), konum (15) ve tarih/saat (15) kriterlerini kullanır; malzeme eşleşme puanına katılmaz. Fotoğraf yoksa görsel puanı eksik kalır. İki fotoğraf varsa görseller karşılaştırılır; tek fotoğraf varsa, görselden tahmin edilen baskın renk diğer ilanın rengiyle karşılaştırılır. Eksik kriterler puana katkı yapmaz ve skor normalize edilmez; veri kapsamı/güvenilirliği ayrıca gösterilir.
- Eşleşme seviyeleri: %85-100 çok güçlü, %70-84 güçlü, %50-69 olası, %0-49 zayıf. Veri kapsamı %70'in altındaysa güvenilirlik düşük, %70-89 arasındaysa orta, %90 ve üzerindeyse yüksektir.
- Uyumlu kategorilerin eşleşmeleri veritabanında güncellenir; öğrenciye ve güvenlik eşleşme listesine yalnızca 40 ve üzeri puanlı çiftler sunulur. Teslim talebi oluşturmak için eşleşmenin en az 60 puan alması gerekir. Aynı buluntu ilanı birden fazla kayıp ilanıyla eşleşebilir. Bildirimler FastAPI modunda kalıcıdır.
- Öğrenci açık kayıp ilanını, güvenlik kendi aktif buluntu ilanını silebilir. Silinen kayıtlar geçmiş teslim/eşleşme kayıtlarını korumak için soft-delete edilir; teslim sürecindeki ilanlar silinemez.

## macOS üzerinde MAMP MySQL

MAMP MySQL bu geliştirme ortamında `127.0.0.1:8889`, veritabanı adı `deu_kayip_esya` şeklindedir. Bağımlılıkları kurup API'yi çalıştırın:

```bash
.venv/bin/pip install -r requirements.txt
export DATABASE_URL='mysql+pymysql://root:<MAMP_MYSQL_PASSWORD>@127.0.0.1:8889/deu_kayip_esya'
.venv/bin/uvicorn backend.main:app --reload
```

Parolada `@`, `:` veya `/` gibi URL karakterleri varsa URL-encode edin. `DATABASE_URL` zorunludur; uygulama MySQL dışında bir veritabanıyla başlamaz. Açılışta uygulama aşağıdaki Türkçe tabloları oluşturur:

| Tablo | İçerik |
| --- | --- |
| `fakulteler` | Fakülte, kampüs ve konum referansları |
| `esya_kategorileri` | Telefon, cüzdan, çanta ve benzeri eşya türleri |
| `ogrenciler` | `@ogr.deu.edu.tr` öğrenci hesapları |
| `guvenlik_personeli` | Güvenlik hesapları; yönetici yetkisi hesap üzerinde tutulur |
| `kullanici_oturumlari` | Öğrenci ve personel oturumları |
| `kayip_ilanlari` | Öğrenci kayıp ilanları |
| `buluntu_ilanlari` | Güvenlik/yönetici buluntu ilanları |
| `eslesmeler` | Benzerlik puanları |
| `bildirimler` | Öğrenci eşleşme bildirimleri |
| `sistem_ayarlari` | Eşleştirme algoritması ayarları |
| `teslim_kodlari` | Teslim talepleri ve doğrulama kodları |

Uygulamayı `http://127.0.0.1:8000` veya statik arayüzü `http://127.0.0.1:5500` üzerinden açabilirsiniz. Yüklenen fotoğraflar varsayılan olarak `backend/uploads` klasörüne kaydedilir; MySQL yalnızca dosya adını tutar. Bu klasörü silmeyin ve yedeklerde veritabanıyla birlikte saklayın.

İlk yetkili personel hesabını oluşturmak için `ADMIN_EMAIL` ve `ADMIN_PASSWORD` ortam değişkenlerini birlikte ayarlayın; hesap `guvenlik_personeli` tablosunda yönetici yetkisiyle saklanır. `UPLOAD_DIR` yüklenen fotoğrafların saklanacağı dizini, `COOKIE_SECURE=true` ise HTTPS ortamında güvenli oturum çerezini etkinleştirir.

## Önemli sınırlar

Bu sürüm proje/demo amaçlıdır; `@ogr.deu.edu.tr` uzantısını kontrol eder ancak DEÜ kimlik sağlayıcısı üzerinden e-posta veya kimlik doğrulaması yapmaz. Gerçek kullanıma açılmadan önce üniversitenin kimlik sağlayıcısıyla entegrasyon, HTTPS, MySQL yedekleme ve kurumun güvenlik/gizlilik gereksinimleri tamamlanmalıdır.

Görsel puanı harici servis veya eğitilmiş model değil, değiştirilebilir sunucu servisi içinde çalışan renk histogramı ve dHash benzerliğiyle hesaplanır; tek fotoğrafta baskın renk yaklaşık olarak tahmin edilir. Bu yöntem nesne tanıma yapmaz. Benzer görsel, eşyanın aynı veya sahibinin kim olduğunu kanıtlamaz; eşleşme puanı da yalnızca inceleme önerisidir.

## Git çalışma kuralı

- `main` dalına doğrudan push yapılmaz.
- Her görev için `feat/gorev-adi` dalı açılır ve tamamlandığında `dev` dalına Pull Request gönderilir.
