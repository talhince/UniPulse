/**
 * LIGHT / DARK theme (D3 class diagram 1: enum Theme, User.theme = LIGHT, toggleTheme()).
 * The backend has no theme field, so the choice is kept in localStorage.
 * index.html applies the stored theme before React loads to avoid a flash.
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { readJSON, writeJSON } from '../lib/storage.js';

const ThemeContext = createContext(null);
const THEME_KEY = 'theme';

function initialTheme() {
  const stored = readJSON(THEME_KEY);
  if (stored === 'LIGHT' || stored === 'DARK') return stored;
  return 'LIGHT'; // D3 default: theme = LIGHT
}

export function ThemeProvider({ children }) {
  const [theme, setTheme] = useState(initialTheme);

  useEffect(() => {
    const root = document.documentElement;
    root.dataset.theme = theme === 'DARK' ? 'dark' : 'light';
    root.style.colorScheme = theme === 'DARK' ? 'dark' : 'light';
    writeJSON(THEME_KEY, theme);
  }, [theme]);

  const toggleTheme = useCallback(() => setTheme((t) => (t === 'DARK' ? 'LIGHT' : 'DARK')), []);

  const value = useMemo(() => ({ theme, toggleTheme }), [theme, toggleTheme]);
  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme() {
  const context = useContext(ThemeContext);
  if (!context) throw new Error('useTheme must be used inside <ThemeProvider>');
  return context;
}
