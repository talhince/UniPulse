import { useEffect, useState } from 'react';
import { organizerApi } from '../api/services.js';
import { useLanguage } from '../context/LanguageContext.jsx';
import { PrivacyNotice } from './PrivacyNotice.jsx';

/**
 * An organizer who is also a student did not register, so never saw the KVKK notice: it pops up
 * until accepted. "Not now" closes it for this visit; trying to attend brings it back.
 */
export function OrganizerPrivacy() {
  const { t } = useLanguage();
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const check = () =>
      organizerApi
        .privacy()
        .then((status) => setOpen(status.required))
        .catch(() => {}); // it shows up on the next visit
    check();
    window.addEventListener('unipulse:kvkk', check);
    return () => window.removeEventListener('unipulse:kvkk', check);
  }, []);

  const accept = () => {
    organizerApi
      .acceptPrivacy()
      .then(() => setOpen(false))
      .catch(() => {}); // stays open, so it can be tried again
  };

  return (
    <PrivacyNotice
      open={open}
      onClose={() => setOpen(false)}
      onAccept={accept}
      closeLabel={t('privacy.notNow')}
      intro={t('privacy.organizerIntro')}
    />
  );
}
