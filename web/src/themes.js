import { useEffect } from 'react';

// Store color themes a seller can pick. Tokens are in styles.css under [data-theme=…];
// swatches here are only for the picker (button, accent, surface).
export const THEMES = [
  { id: 'sand', sw: ['#3A342D', '#B49C76', '#F3EFE8'] },
  { id: 'autumn', sw: ['#5C3A2A', '#A8743F', '#F5EDE5'] },
  { id: 'twilight', sw: ['#30354B', '#8E7FA0', '#EFEDF4'] },
  { id: 'tulum', sw: ['#5B5F4A', '#8C8F6E', '#EFF0E8'] },
  { id: 'nordic', sw: ['#3A4148', '#93A3AE', '#EEF2F4'] },
  { id: 'plum', sw: ['#4B2C5E', '#9B7FAE', '#F2ECF5'] },
  { id: 'rosewood', sw: ['#7A3446', '#C08891', '#F8ECEE'] },
];
const IDS = THEMES.map((t) => t.id);

// Applies a store theme to the whole page while mounted. `?theme=` previews one without saving.
export function useTheme(theme) {
  useEffect(() => {
    const q = new URLSearchParams(location.search).get('theme');
    const id = IDS.includes(q) ? q : IDS.includes(theme) ? theme : 'sand';
    const root = document.documentElement;
    if (id === 'sand') delete root.dataset.theme;
    else root.dataset.theme = id;
    return () => {
      delete root.dataset.theme;
    };
  }, [theme]);
}
