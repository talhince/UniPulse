/** The interface is English, but clubs often write in Turkish; tell screen readers which is which. */
export const contentLang = (text) => (/[çğışÇĞİŞöüÖÜ]/.test(text || '') ? 'tr' : undefined);
