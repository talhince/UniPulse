/**
 * Event categories — the `category` enum from the D3 class diagram and backend models.
 * `tone` drives a small, low-chroma colour dot (see .cat-dot in index.css).
 */
export const CATEGORIES = [
  { value: 'TECHNOLOGY', label: 'Technology', tone: 'tech' },
  { value: 'MUSIC', label: 'Music', tone: 'music' },
  { value: 'SPORTS', label: 'Sports', tone: 'sports' },
  { value: 'CAREER', label: 'Career', tone: 'career' },
  { value: 'ARTS', label: 'Arts', tone: 'arts' },
  { value: 'ACADEMIC', label: 'Academic', tone: 'academic' },
];

const BY_VALUE = Object.fromEntries(CATEGORIES.map((c) => [c.value, c]));

export const categoryLabel = (value) => BY_VALUE[value]?.label ?? value;
export const categoryTone = (value) => BY_VALUE[value]?.tone ?? 'tech';
export const isCategory = (value) => Boolean(BY_VALUE[value]);
