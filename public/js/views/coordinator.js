// Koordinatör çalışma alanı: yan panelle aynı kayıtlar, geniş görünüm (görev sırası, bekleyen sorular, denetim, bugün tamamlananlar)
import { mountCoordinator } from '../coordinator.js';

export function renderCoordinator(view) {
  const box = document.createElement('div');
  view.replaceChildren(box);
  mountCoordinator(box, { mode: 'page' }).focus();
}
