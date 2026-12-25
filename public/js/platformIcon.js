// Küçük kanal işaretleri (Ajanda kartları ve listesi): renkli karo üstünde sade çizim; dış dosya kullanılmaz
const GLYPHS = {
  instagram: '<rect x="4.5" y="4.5" width="15" height="15" rx="4.5"/><circle cx="12" cy="12" r="3.6"/><circle cx="16.4" cy="7.6" r=".6"/>',
  linkedin: '<path d="M7 11v7M11.5 18v-7M11.5 14.2c0-4 6-4 6 0V18M7 7v.1"/>',
  youtube: '<path d="M9.5 7.5v9l7.5-4.5z" fill="currentColor"/>',
  tiktok: '<path d="M13.5 4.5v10a3.7 3.7 0 1 1-3.7-3.7M13.5 4.5c.4 2.8 2.2 4.3 4.7 4.4"/>',
  facebook: '<path d="M15.5 5h-1.2a3 3 0 0 0-3 3v11M8 12h6.5"/>',
  x: '<path d="M6 6l12 12M18 6 6 18"/>',
  web: '<circle cx="12" cy="12" r="7.5"/><path d="M4.5 12h15M12 4.5c-4 4.500-4 10.500 0 15 4-4.500 4-10.500 0-15"/>'
};
export const platformIcon = p => `<span class="pf pf-${GLYPHS[p] ? p : 'web'}" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">${GLYPHS[p] || GLYPHS.web}</svg></span>`;
