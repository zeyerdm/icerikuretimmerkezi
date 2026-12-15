// Tarayıcıda arka plan temizleme yardımcısı (@imgly/background-removal)
let _removeBg = null;

/**
 * Verilen görselin (Blob / File / URL) arka planını tarayıcıda kaldırıp şeffaf PNG Blob döndürür.
 * @param {Blob|File|string} source
 * @param {{ onProgress?: (key: string, current: number, total: number) => void }} opts
 * @returns {Promise<Blob>}
 */
export async function removeImageBackground(source, opts = {}) {
  if (!_removeBg) {
    const mod = await import('https://esm.sh/@imgly/background-removal@1.7.0');
    _removeBg = mod.removeBackground || (mod.default && mod.default.removeBackground);
    if (typeof _removeBg !== 'function') throw new Error('Arka plan temizleme modülü yüklenemedi.');
  }
  return _removeBg(source, {
    progress: typeof opts.onProgress === 'function' ? opts.onProgress : undefined
  });
}
