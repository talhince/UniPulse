# UniPulse - Geliştirme Kuralları ve Mimari Sözleşme

## Proje Özeti
Üniversite kulüp etkinlikleri ve Wordle mini oyunu içeren web uygulaması (D1, D2, D3 dokümanlarına tam uyumlu).
- **Frontend:** React (Vite + Tailwind CSS) -> `/frontend` klasörü
- **Backend:** Python FastAPI (SQLAlchemy + Pydantic + PostgreSQL) -> `/backend` klasörü
- **Auth:** JWT (Bearer Token), roller: `STUDENT` ve `ORGANIZER`

## Çalışma Sınırları (Kritik)
- **Backend Geliştiricisi:** Sadece `/backend` klasörü içinde değişiklik yapar. `/frontend` klasörüne dokunmaz.
- **Frontend Geliştiricisi:** Sadece `/frontend` klasörü içinde değişiklik yapar. `/backend` klasörüne dokunmaz.
- İki taraf arasındaki tek iletişim noktası kök dizindeki `api-contract.json` dosyasıdır.

## Backend Mimari ve İş Kuralları (D3 SDD)
- **Katmanlar:** `AuthService`, `EventController`, `RegistrationService`, `GoogleCalendarService`, `GameController`.
- **Modeller:** `User` (abstract/base), `Student` (`kvkk_accepted`), `ClubOrganizer` (`club_id`), `Club`, `Event` (`category` enum: TECHNOLOGY, MUSIC, SPORTS, CAREER, ARTS, ACADEMIC), `Registration`, `CalendarEntry`, `WordleGame`.
- **Şifre Kuralı:** En az 1 büyük harf, 1 küçük harf ve 1 rakam zorunludur. Şifreler hash'lenerek saklanır.
- **Kayıt Kuralı:** Public register endpoint'i sadece `STUDENT` oluşturur; `ORGANIZER` hesabı sistem/admin tarafından oluşturulur.
- **Atomik Kapasite Kontrolü:** Etkinliğe katılımda (`attend`) race condition önlemek için `BEGIN; SELECT ... FOR UPDATE` transaction'ı kullanılır. Kapasite doluysa `400 Bad Request` (`EVENT_FULL`) döner.
- **Cascade Silme:** Bir `Event` silindiğinde bağlı `Registration` ve `CalendarEntry` kayıtları da silinir (ve varsa Google Calendar'dan kaldırılır).

## Frontend Mimari ve UX Kuralları (D2 SRS & D3 SDD)
- **Sayfalar:** `Login/Register`, `EventFeed` (tarih, kategori, kulüp filtreli), `EventDetails` ("Attend Event" ve "Add to Google Calendar" butonları), `MyEvents` (Upcoming & Past sekmeleri), `ClubDashboard` (Organizer CRUD ve canlı katılımcı sayısı), `WordleGame` (günlük oyun, istatistikler ve Top 3).
- **Tema:** `LIGHT` ve `DARK` tema desteği.
- **Usability:** Öğrenci ana ekrandan en fazla 3 tıklamayla etkinliği bulup katılabilmelidir.