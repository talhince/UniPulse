/**
 * Event categories — the `category` enum from the D3 class diagram and backend models.
 * `tone` drives a small, low-chroma colour dot (see .cat-dot in index.css).
 */
import { getLang } from './i18n.js';

export const CATEGORIES = [
  { value: 'TECHNOLOGY', label: 'Technology', tr: 'Teknoloji', tone: 'tech' },
  { value: 'MUSIC', label: 'Music', tr: 'Müzik', tone: 'music' },
  { value: 'SPORTS', label: 'Sports', tr: 'Spor', tone: 'sports' },
  { value: 'CAREER', label: 'Career', tr: 'Kariyer', tone: 'career' },
  { value: 'ARTS', label: 'Arts', tr: 'Sanat', tone: 'arts' },
  { value: 'ACADEMIC', label: 'Academic', tr: 'Akademik', tone: 'academic' },
];

const BY_VALUE = Object.fromEntries(CATEGORIES.map((c) => [c.value, c]));

export const categoryLabel = (value, lang = getLang()) => {
  const item = BY_VALUE[value];
  if (!item) return value;
  return lang === 'tr' ? item.tr : item.label;
};
export const categoryTone = (value) => BY_VALUE[value]?.tone ?? 'tech';
export const isCategory = (value) => Boolean(BY_VALUE[value]);
