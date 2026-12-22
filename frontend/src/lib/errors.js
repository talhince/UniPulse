/**
 * Clear, descriptive messages (EN & TR) for every error code the API can return
 * (SRS usability requirement: "Clear and descriptive error messages shall be
 * displayed when an action fails").
 */
import { getLang } from './i18n.js';

const MESSAGES = {
  en: {
    EVENT_FULL: 'This event is full, so registration is closed.',
    EVENT_ENDED: 'This event has already ended, so registration is closed.',
    NOT_REGISTERED: 'You’re not registered for this event.',
    ALREADY_REGISTERED: 'You are already registered for this event.',
    INVALID_GUESS: 'Your guess needs exactly five letters.',
    ALREADY_IN_CLUB: 'This organizer is already in that club.',
    LAST_CLUB: 'An organizer must stay in at least one club.',
    CLUB_EXISTS: 'A club with that name already exists.',
    CLUB_IN_USE: 'Move or delete the club’s organizers and events first.',
    CLUB_NOT_FOUND: 'That club no longer exists.',
    ADMIN_ONLY: 'This needs an SKS admin account.',
    EVENT_CANCELLED: 'This event was cancelled.',
    ALREADY_CANCELLED: 'This event is already cancelled.',
    USER_NOT_FOUND: 'That account no longer exists.',
    INVALID_IMAGE: 'The poster must be a JPG, PNG or WEBP image.',
    IMAGE_TOO_LARGE: 'The poster is too large (2 MB at most).',
    NOT_IN_WORD_LIST: 'Not in the word list. Try a real English word.',
    GAME_OVER: 'Today’s game is finished. A new word arrives tomorrow.',
    KVKK_REQUIRED: 'Please accept the privacy notice (KVKK) first.',
    RATING_REQUIRES_ATTENDANCE: 'Attend at least 5 events in this club before rating it.',
    STUDENT_ONLY: 'This action is only available to student accounts.',
    EVENT_NOT_FOUND: 'We couldn’t find this event. It may have been cancelled by its organizer.',
    NOT_AUTHENTICATED: 'Please log in to continue.',
    INVALID_TOKEN: 'Your session has expired. Please log in again.',
    INVALID_CREDENTIALS: 'Wrong email or password.',
    EMAIL_TAKEN: 'An account with this email already exists. Try logging in instead.',
    ORGANIZER_ONLY: 'This action is only available to club organizers.',
    NOT_CLUB_ORGANIZER: 'You can only manage your own club’s events.',
    CAPACITY_BELOW_PARTICIPANTS: 'Capacity can’t be lower than the number of students already registered.',
    NETWORK_ERROR: 'We can’t reach the UniPulse server right now. Check your connection and try again.',
    VALIDATION_ERROR: 'Some details need another look. Check the highlighted fields.',
    _SERVER: 'The server ran into a problem. Please try again in a moment.',
    _FALLBACK: 'Something went wrong. Please try again.',
  },
  tr: {
    EVENT_FULL: 'Bu etkinliğin kontenjanı dolu, kayıtlar kapandı.',
    EVENT_ENDED: 'Bu etkinlik sona erdiği için kayıt alınmıyor.',
    NOT_REGISTERED: 'Bu etkinliğe kayıtlı değilsin.',
    ALREADY_REGISTERED: 'Bu etkinliğe zaten kayıtlısın.',
    INVALID_GUESS: 'Tahminin tam olarak 5 harf olmalı.',
    ALREADY_IN_CLUB: 'Bu organizatör zaten o kulüpte.',
    LAST_CLUB: 'Bir organizatör en az bir kulüpte kalmalıdır.',
    CLUB_EXISTS: 'Bu isimde bir kulüp zaten var.',
    CLUB_IN_USE: 'Önce kulübün organizatörlerini ve etkinliklerini taşı veya sil.',
    CLUB_NOT_FOUND: 'Bu kulüp artık mevcut değil.',
    ADMIN_ONLY: 'Bu işlem için SKS yönetici hesabı gerekir.',
    EVENT_CANCELLED: 'Bu etkinlik iptal edildi.',
    ALREADY_CANCELLED: 'Bu etkinlik zaten iptal edilmiş.',
    USER_NOT_FOUND: 'Bu hesap artık mevcut değil.',
    INVALID_IMAGE: 'Afiş JPG, PNG veya WEBP formatında olmalı.',
    IMAGE_TOO_LARGE: 'Afiş dosyası çok büyük (en fazla 2 MB).',
    NOT_IN_WORD_LIST: 'Kelime listesinde yok. Geçerli bir İngilizce kelime dene.',
    GAME_OVER: 'Bugünkü oyun tamamlandı. Yarın yeni kelime gelecek.',
    KVKK_REQUIRED: 'Lütfen önce aydınlatma metnini (KVKK) kabul et.',
    RATING_REQUIRES_ATTENDANCE: 'Bu kulübü oylamak için en az 5 etkinliğine katılmış olmalısın.',
    STUDENT_ONLY: 'Bu işlem yalnızca öğrenci hesaplarına açıktır.',
    EVENT_NOT_FOUND: 'Bu etkinlik bulunamadı. Organizatörü tarafından kaldırılmış olabilir.',
    NOT_AUTHENTICATED: 'Devam etmek için lütfen giriş yap.',
    INVALID_TOKEN: 'Oturumun sona erdi. Lütfen tekrar giriş yap.',
    INVALID_CREDENTIALS: 'E-posta veya şifre hatalı.',
    EMAIL_TAKEN: 'Bu e-posta adresiyle zaten bir hesap var. Giriş yapmayı dene.',
    ORGANIZER_ONLY: 'Bu işlem yalnızca kulüp organizatörlerine açıktır.',
    NOT_CLUB_ORGANIZER: 'Yalnızca kendi kulübünün etkinliklerini yönetebilirsin.',
    CAPACITY_BELOW_PARTICIPANTS: 'Kontenjan, mevcut kayıtlı öğrenci sayısından az olamaz.',
    NETWORK_ERROR: 'Şu an UniPulse sunucusuna ulaşılamıyor. Bağlantını kontrol edip tekrar dene.',
    VALIDATION_ERROR: 'Bazı alanları tekrar kontrol etmen gerekiyor.',
    _SERVER: 'Sunucuda bir sorun oluştu. Lütfen biraz sonra tekrar dene.',
    _FALLBACK: 'Bir şeyler ters gitti. Lütfen tekrar dene.',
  },
};

const FIELD_MESSAGES = {
  en: {
    full_name: 'Enter your full name (up to 120 characters).',
    email: 'Enter a valid email address.',
    password: 'Use at least one uppercase letter, one lowercase letter and one number (max 72 bytes).',
    kvkk_accepted: 'Please accept the privacy notice to create an account.',
    title: 'Enter a title (up to 200 characters).',
    description: 'Check the description.',
    category: 'Choose a category.',
    date: 'Enter a valid date.',
    start_time: 'Enter a valid start time.',
    end_time: 'Enter a valid end time.',
    location: 'Enter a location (up to 200 characters).',
    capacity: 'Capacity must be a whole number greater than 0.',
    _endTimeOrder: 'The end time must be after the start time.',
    _default: 'Check this field.',
  },
  tr: {
    full_name: 'Ad soyad gir (en fazla 120 karakter).',
    email: 'Geçerli bir e-posta adresi gir.',
    password: 'En az bir büyük harf, bir küçük harf ve bir rakam kullan (en fazla 72 bayt).',
    kvkk_accepted: 'Hesap oluşturmak için aydınlatma metnini onaylamalısın.',
    title: 'Bir başlık gir (en fazla 200 karakter).',
    description: 'Açıklamayı kontrol et.',
    category: 'Bir kategori seç.',
    date: 'Geçerli bir tarih gir.',
    start_time: 'Geçerli bir başlangıç saati gir.',
    end_time: 'Geçerli bir bitiş saati gir.',
    location: 'Bir konum gir (en fazla 200 karakter).',
    capacity: 'Kontenjan 0’dan büyük bir tam sayı olmalı.',
    _endTimeOrder: 'Bitiş saati başlangıç saatinden sonra olmalı.',
    _default: 'Bu alanı kontrol et.',
  },
};

/** @param {unknown} error an ApiError (or anything thrown) */
export function errorMessage(error, fallback, lang = getLang()) {
  const table = MESSAGES[lang] || MESSAGES.en;
  const fb = fallback ?? table._FALLBACK;
  if (!error) return fb;
  if (table[error.code]) return table[error.code];
  if (error.status >= 500) return table._SERVER;
  return fb;
}

/** Maps ApiError.fields (backend names) to localized messages keyed by the same names. */
export function fieldErrors(error, lang = getLang()) {
  if (!error?.fields) return {};
  const msg = MESSAGES[lang] || MESSAGES.en;
  const fmsg = FIELD_MESSAGES[lang] || FIELD_MESSAGES.en;
  const out = {};
  for (const [field, raw] of Object.entries(error.fields)) {
    if (field === '_form') {
      out._form = /end_time/.test(raw) ? fmsg._endTimeOrder : msg.VALIDATION_ERROR;
    } else {
      out[field] = fmsg[field] || fmsg._default;
    }
  }
  return out;
}
