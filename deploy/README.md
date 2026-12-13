# unipulse.site yayına alma (Cloudflare Tunnel + Docker)

```
tarayıcı → Cloudflare (HTTPS) → tunnel → web (nginx) → /api → api (FastAPI) → db (PostgreSQL)
```

Modemde port açmaya ve sabit IP'ye gerek yoktur.

## 1. Domain'i Cloudflare'e taşı (bir kez)

1. https://dash.cloudflare.com hesabı aç, **Add a domain** → `unipulse.site` → **Free** plan.
2. Cloudflare iki nameserver verir (`xxx.ns.cloudflare.com`).
3. turkticaret.net panelinde domain'in nameserver'larını bu ikisiyle değiştir.
4. Cloudflare'de domain **Active** olana kadar bekle (genelde birkaç saat, en fazla 48 saat).
5. **DNS → Records**: `unipulse.site` ve `www` için eski `31.186.11.254` kayıtlarını sil.
   Silinmezse tunnel aynı ada kayıt oluşturamaz.

## 2. Tunnel oluştur (bir kez)

1. Cloudflare panelinde **Networking → Tunnels → Create a tunnel** → ad: `unipulse`.
2. Kurulum ekranındaki komutta `eyJ...` ile başlayan uzun değer **token**'dır; kopyala.
   Komutu çalıştırma, Docker bunu kendisi yapacak. Token'ı kimseyle paylaşma.
3. Tunnel içinde **Routes → Add route → Published application**:
   - Domain: `unipulse.site` (subdomain boş), Service URL: `http://web:80`
   - İstersen ikinci bir route: subdomain `www`, aynı Service URL.

## 3. Sunucu bilgisayarı hazırla

1. Docker Desktop (Windows) veya Docker Engine (Linux) ve Git kur.
2. Uyku modunu kapat. Windows'ta Docker Desktop → Settings → *Start Docker Desktop when you sign in*.
   Elektrik kesintisinden sonra oturum açılmadan Docker Desktop başlamaz.
3. Projeyi indir:
   ```
   git clone https://github.com/talhince/UniPulse.git
   cd UniPulse
   git switch deploy
   ```
4. `.env.prod.example` dosyasını `.env.prod` olarak kopyala ve üç değeri doldur.
   Rastgele değer üretmek için (iki kez çalıştır):
   ```
   docker run --rm python:3.11-slim python -c "import secrets; print(secrets.token_hex(32))"
   ```

## 4. Başlat

```
docker compose -f docker-compose.prod.yml --env-file .env.prod up -d --build
```

Sunucuda http://localhost:8080, internetten https://unipulse.site açılmalı.

## 5. Organizatör hesabı ve kulüp oluştur

```
docker compose -f docker-compose.prod.yml --env-file .env.prod exec api python create_organizer.py --club "Computer Science Club" --name "Ad Soyad" --email kisi@universite.edu
```

`seed.py` sunucuda **çalıştırılmaz**: deneme hesaplarının şifreleri herkesçe bilinir.

## Bakım

Aşağıdaki komutların başına `docker compose -f docker-compose.prod.yml --env-file .env.prod` yazılır.

| İş | Komut |
|---|---|
| Güncelle | `git pull` sonra `... up -d --build` |
| Durum | `... ps` |
| Günlükler | `... logs -f api tunnel` |
| Durdur | `... down` (veriler kalır; `-v` eklersen **silinir**) |
| Yedek al | `... exec db pg_dump -U unipulse_user -f /tmp/yedek.sql unipulse_db` sonra `... cp db:/tmp/yedek.sql yedek.sql` |

## Herkese açmadan önce

- Giriş ve kayıt uçlarında deneme sınırı yok. Cloudflare → **Security** altında `/api/auth/` yolu için
  bir rate limiting kuralı ekle.
- Kayıt herkese açık; herhangi bir e-posta ile öğrenci hesabı açılabilir.
- Sadece ekip görsün istiyorsan Cloudflare **Access** ile siteyi e-posta doğrulamasının arkasına al.
