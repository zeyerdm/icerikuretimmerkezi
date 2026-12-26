// Plan ve tasarım bağı: planlanan içerikten tasarıma geçiş, var olan tasarımı bağlama ve çift kayıt birleştirme
import { api } from '../api.js';
import { esc, openModal, toast, busy } from '../ui.js';
import { state } from '../app.js';

const when = iso => (iso ? new Date(iso).toLocaleDateString('tr-TR', { day: 'numeric', month: 'long' }) : 'tarihsiz');
const MATCH = { fikir: 'Aynı fikirden', baslik: 'Aynı başlık' };
const choice = (value, title, sub, on) => `<label class="fi-design ${on ? 'on' : ''}"><input type="radio" name="pick" value="${esc(value)}" ${on ? 'checked' : ''}><span><b>${esc(title)}</b><small>${esc(sub)}</small></span></label>`;
const wireChoices = form => form.addEventListener('change', e => { if (e.target.name === 'pick') form.querySelectorAll('.fi-design').forEach(l => l.classList.toggle('on', l.querySelector('input').checked)); });

// İçerik penceresindeki tasarım satırı. close: içerik penceresini kapatır; refresh: açan sayfayı yeniler
export async function wireDesignLink(box, content, { close, refresh }) {
  let r;
  try { r = await api.designLinks(content.id); } catch { return; } // satır gelmezse pencere olduğu gibi çalışır
  if (!box.isConnected) return;
  const d = r.duplicate;
  const own = content.postId;
  box.innerHTML = `
    ${d ? `<div class="notice mb-4"><div><b>Bu iş takvimde iki kez görünüyor.</b><br>Plan: ${esc(d.plan.title)} (${esc(when(d.plan.scheduledAt))})<br>Tasarımın kaydı: ${esc(d.other.title)} (${esc(when(d.other.scheduledAt))})</div><button type="button" class="btn btn-sm" data-pl-merge>Birleştir</button></div>` : ''}
    ${r.designable && !own ? `<div class="notice notice-info mb-4"><div>Bu içeriğin tasarımı henüz yok.</div>${r.designs.length ? '<button type="button" class="btn btn-sm" data-pl-pick>Var olanı bağla</button>' : ''}<button type="button" class="btn btn-sm btn-primary" data-pl-make>Tasarla</button>${content.promptId ? '' : '<button type="button" class="btn btn-sm btn-ghost" data-pl-visual title="Yapay zekâ kullanılmaz">Görsel prompt hazırla</button>'}</div>` : ''}`;
  box.onclick = async e => {
    if (e.target.closest('[data-pl-make]')) {
      state.planFor = { brandId: content.brandId, contentId: content.id, title: content.title, scheduledAt: content.scheduledAt, known: null };
      close();
      location.hash = `#/m/${content.brandId}/post`;
      return;
    }
    if (e.target.closest('[data-pl-visual]')) {
      state.visualFor = { brandId: content.brandId, contentId: content.id, title: content.title };
      close();
      location.hash = `#/m/${content.brandId}/prompt`;
      return;
    }
    if (e.target.closest('[data-pl-pick]')) {
      const m = openModal({ title: 'Tasarım bağla', submitLabel: 'Bağla',
        body: `<p class="small muted mb-3">"${esc(content.title)}" içeriğinin başlığı ve tarihi korunur.</p><div class="pl-list" role="radiogroup" aria-label="Tasarım">${r.designs.map((p, i) => choice(p.id, p.title, [MATCH[p.match], `Son düzenleme ${when(p.updatedAt)}`].filter(Boolean).join(' · '), i === 0)).join('')}</div>`,
        onSubmit: async fd => { await api.linkPlan(content.brandId, fd.get('pick'), content.id); toast('Tasarım içeriğe bağlandı.', 'success'); close(); refresh(); } });
      wireChoices(m.form);
      return;
    }
    const mg = e.target.closest('[data-pl-merge]');
    if (mg) {
      if (!confirm(`Tasarım "${d.plan.title}" planına bağlansın mı? Planın tarihi (${when(d.plan.scheduledAt)}) kalır; öbür kayıt çöp kutusuna gider.`)) return;
      try { await busy(mg, () => api.linkPlan(content.brandId, d.postId, d.planId, true)); toast('Kayıtlar birleştirildi. Öbür kayıt çöp kutusunda.', 'success', 5000); close(); refresh(); } catch (err) { toast(err.message, 'error'); }
    }
  };
}

// Post stüdyosunun başındaki satır: "Tasarla" ile gelindiyse hangi plan için çalışıldığı görünür
export function planBanner(view, brand, posts) {
  const p = state.planFor;
  if (!p) return;
  if (p.brandId !== brand.id) { state.planFor = null; return; }
  p.known = new Set(posts.map(x => x.id)); // yalnız bundan sonra açılan yeni tasarım bağlanır
  const el = document.createElement('div');
  el.className = 'notice notice-info mb-4'; el.id = 'plan-for';
  el.innerHTML = `<div><b>${esc(p.title)}</b> (${esc(when(p.scheduledAt))}) için tasarlıyorsun. Yeni tasarımın bu plana bağlanır.</div><button type="button" class="btn btn-sm" data-plan-off>Vazgeç</button>`;
  el.querySelector('[data-plan-off]').addEventListener('click', () => { state.planFor = null; el.remove(); });
  view.querySelector('.page-head').after(el);
  const topic = view.querySelector('#qp-topic');
  if (topic && !topic.value) topic.value = p.title;
}

// Yeni açılan tasarımı bekleyen plana bağlar; bağlandıysa true
export async function claimPlan(brand, post) {
  const p = state.planFor;
  if (!p || p.brandId !== brand.id || !p.known || p.known.has(post.id) || post.content || post.editingTemplate || post.kind === 'seri') return false;
  state.planFor = null;
  try { await api.linkPlan(brand.id, post.id, p.contentId); toast(`Tasarım "${p.title}" planına bağlandı.`, 'success', 4000); return true; }
  catch (err) { toast(`Tasarım plana bağlanamadı: ${err.message}`, 'error'); return false; }
}

// Düzenleyicideki "Takvime ekle": bekleyen planlardan birine bağla ya da yeni içerik aç
export async function scheduleDialog(brand, post, done) {
  const { plans } = await api.postPlans(brand.id, post.id);
  const d = new Date(); d.setDate(d.getDate() + 1); d.setHours(12, 0, 0, 0);
  const add = async () => { await api.schedulePost(brand.id, post.id, d.toISOString()); toast('Takvime yarın 12:00 için eklendi; takvimden tarihini değiştirebilirsin.', 'success', 5000); await done(); };
  if (!plans.length) return add();
  const first = plans[0].match ? plans[0].id : '';
  const m = openModal({ title: 'Takvime ekle', submitLabel: 'Ekle',
    body: `<p class="small muted mb-3">Bu tasarım zaten planladığın bir iş içinse o plana bağla; takvimde ikinci bir kayıt açılmaz.</p>
      <div class="pl-list" role="radiogroup" aria-label="Takvim kaydı">${choice('', 'Yeni içerik olarak ekle', 'Yarın 12:00', !first)}${plans.map(p => choice(p.id, p.title, [MATCH[p.match], when(p.scheduledAt), state.meta.contentTypes[p.type]].filter(Boolean).join(' · '), p.id === first)).join('')}</div>`,
    onSubmit: async fd => {
      if (!fd.get('pick')) return add();
      await api.linkPlan(brand.id, post.id, fd.get('pick'));
      toast('Tasarım plana bağlandı; planın tarihi korundu.', 'success', 4000);
      await done();
    } });
  wireChoices(m.form);
}
