// Ayarlar: AI bağlantısı, güncelleme (ve önceki sürüme dönüş), yedekler.
// AI anahtarı sunucuya yazılır ve bir daha tarayıcıya gönderilmez.
import { api } from '../api.js';
import { THEMES, themePref, setTheme, THEME_ENABLED } from '../theme.js';
import { esc, icon, toast, openModal, pageHead, emptyState, busy } from '../ui.js';
import { reminderPrefs, setReminderPrefs } from '../reminders.js';
import { qrMatrix, drawQr } from '../qr.js';
import { state, renderChrome, refreshBrands } from '../app.js';

const fmtSize = n => n >= 1024 * 1024 ? (n / 1024 / 1024).toFixed(1).replace('.', ',') + ' MB' : Math.max(1, Math.round(n / 1024)) + ' KB';
const fmtShort = iso => new Date(iso).toLocaleString('tr-TR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
const fmtWhen = iso => new Date(iso).toLocaleString('tr-TR', { day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' });

function backupRows(list) {
  if (!list.length) return emptyState({ icon: 'archive', title: 'Henüz yedek yok', text: 'İlk otomatik yedek, kaydedilecek veri olduğunda alınır; istersen şimdi elle alabilirsin.', compact: true });
  return `<div class="table-wrap"><table class="table" id="backup-table">
    <thead><tr><th>Tarih</th><th>Tür</th><th>Boyut</th><th></th></tr></thead>
    <tbody>${list.map(b => `<tr data-name="${esc(b.name)}">
      <td class="nowrap">${esc(fmtShort(b.createdAt))}</td><td>${esc(b.kindLabel)}</td><td>${esc(fmtSize(b.size))}</td>
      <td class="row-actions">
        <a class="btn btn-sm" href="/api/backups/${encodeURIComponent(b.name)}" download>İndir</a>
        <button class="btn btn-sm" type="button" data-action="restore-backup">Geri yükle</button>
        <button class="btn btn-sm btn-ghost" type="button" data-action="delete-backup" aria-label="Yedeği sil">Sil</button>
      </td></tr>`).join('')}</tbody></table></div>`;
}

// Sunucu yeniden başlarken bekler, gelince sayfayı yeniler
async function waitForRestart(out) {
  await new Promise(r => setTimeout(r, 1500));
  for (let i = 0; i < 120; i++) {
    try { await api.health(); location.reload(); return; } catch { await new Promise(r => setTimeout(r, 1000)); }
  }
  out.innerHTML = '<div class="notice notice-error"><div>Uygulama geri gelmedi. Siyah pencereye bak; kapandıysa Baslat dosyasına tekrar çift tıkla.</div></div>';
}

// Ayarlar sekmeleri: Genel ve Yapay zekâ (sağlayıcılar, modeller, karşılaştırma, harcama)
export function settingsTabs(active) {
  return `<div class="tabs" role="tablist" aria-label="Ayarlar bölümleri"><a role="tab" href="#/ayarlar" class="${active === 'genel' ? 'active' : ''}" aria-selected="${active === 'genel'}">Genel</a><a role="tab" href="#/ai/modeller" class="${active === 'ai' ? 'active' : ''}" aria-selected="${active === 'ai'}">Yapay zekâ</a><a role="tab" href="#/ayarlar/ogeler" class="${active === 'ogeler' ? 'active' : ''}" aria-selected="${active === 'ogeler'}">Öğe kütüphanesi</a><a role="tab" href="#/ayarlar/lisanslar" class="${active === 'lisanslar' ? 'active' : ''}" aria-selected="${active === 'lisanslar'}">Lisanslar</a><a role="tab" href="#/ayarlar/hatalar" class="${active === 'hatalar' ? 'active' : ''}" aria-selected="${active === 'hatalar'}">Hata günlüğü</a></div>`;
}

export async function renderSettings(view) {
  const [{ ai, drive: sysDrive, profile = {} }, system, backupData, drive] = await Promise.all([api.settings(), api.system(), api.backups(), api.driveSettings()]);
  // Stok fotoğraf bağlantıları (Pexels, Pixabay): bir kez girilir, bütün markalarda geçerlidir
  const stock = await api.stockStatus().catch(() => ({ providers: [] }));
  state.settings.ai = ai;
  state.settings.drive = sysDrive || drive;
  renderChrome();
  const shortSha = system.sha ? system.sha.slice(0, 7) : 'bilinmiyor';

  view.innerHTML = `
    ${pageHead({ title: 'Ayarlar', desc: 'Yapay zekâ, Google Drive, güncelleme ve yedekler.' })}
    ${settingsTabs('genel')}
    <div class="settings">
      <section class="card" id="theme-card" ${THEME_ENABLED ? '' : 'hidden'}>
        <div class="card-head"><h3>Görünüm</h3></div>
        <div class="seg" role="radiogroup" aria-label="Tema">${Object.entries(THEMES).map(([k, v]) => `<button type="button" role="radio" data-theme-set="${k}" class="${themePref() === k ? 'active' : ''}" aria-checked="${themePref() === k}">${k === 'acik' ? '☀️ ' : k === 'koyu' ? '🌙 ' : '💻 '}${v}</button>`).join('')}</div>
        <p class="hint mt-2">"Sistem" seçilirse bilgisayarın açık/koyu ayarı izlenir. Üst çubuktaki 🌙 düğmesiyle de hızlıca geçebilirsin.</p>
      </section>
      ${system.hosted ? `<section class="card" id="account-card">
        <div class="card-head"><h3>Hesap</h3><span class="pill pill-ok"><span class="dot"></span>Giriş yapıldı</span></div>
        <dl class="kv"><dt>${system.account && system.account.code ? 'Hesap' : 'E-posta'}</dt><dd>${esc(system.account ? system.account.email : '')}</dd></dl>
        <form method="post" action="/hesap/cikis" class="card-actions">
          ${system.account && system.account.code ? '' : '<a class="btn" href="/hesap/sifre-degistir">Şifre değiştir</a>'}
          <button type="submit" class="btn btn-ghost">Çıkış yap</button>
        </form>
      </section>` : ''}
      <section class="card" id="profile-card">
        <div class="card-head"><h3>Profil</h3></div>
        <form id="profile-form" class="stack-sm">
          <div class="form-grid">
            <div class="field"><label for="pf-name">Sosyal medya yöneticisi</label><input class="input" id="pf-name" name="managerName" maxlength="80" value="${esc(profile.managerName || '')}" placeholder="Ad Soyad"></div>
            <div class="field"><label for="pf-title">Unvan</label><input class="input" id="pf-title" name="managerTitle" maxlength="80" value="${esc(profile.managerTitle || '')}" placeholder="Sosyal Medya Yöneticisi"></div>
          </div>
          <p class="hint">Marka kılavuzunun kapağında "Hazırlayan" olarak görünür.</p>
          <div class="row"><button type="submit" class="btn btn-sm btn-primary">Kaydet</button></div>
        </form>
      </section>
      <section class="card" id="remote-card"><div class="card-head"><h3>Telefondan erişim</h3><span id="rm-pill"></span></div><div id="rm-body"><p class="small muted">Yükleniyor…</p></div></section>
      <section class="card" id="reminder-card">
        <div class="card-head"><h3>Hatırlatmalar</h3></div>
        <label class="check"><input type="checkbox" id="rm-summary" ${reminderPrefs().summary ? 'checked' : ''}> Açılışta günün özetini göster (günde bir kez)</label>
        <label class="check mt-2"><input type="checkbox" id="rm-notify" ${reminderPrefs().notify && typeof Notification !== 'undefined' && Notification.permission === 'granted' ? 'checked' : ''} ${typeof Notification === 'undefined' ? 'disabled' : ''}> Yayın saatinden 30 dakika önce bilgisayar bildirimi</label>
        <label class="check mt-2"><input type="checkbox" id="rm-tasks" ${reminderPrefs().tasks ? 'checked' : ''}> Görev hatırlatması: son günü gelen ve geciken görevler için günde bir kez bildirim (09:00'dan sonra)</label>
        <label class="check mt-2"><input type="checkbox" id="rm-sound" ${reminderPrefs().sound ? 'checked' : ''}> Ses efektleri (kaydetme, görev tamamlama, bildirim, hata)</label>
        <p class="hint mt-2">${typeof Notification === 'undefined' ? 'Bu tarayıcı bildirimleri desteklemiyor.' : 'Bildirimler uygulama açıkken (sekme arka planda olsa da) gelir; ilk açışta tarayıcı izin ister.'}</p>
        <fieldset class="field mt-3"><legend class="field-label">Çalışma modu (öneri ve uyarılar)</legend>
          <label class="check"><input type="radio" name="ins-mode" value="proaktif" id="ins-mode-p"> Proaktif: uyarılar kendiliğinden öne çıkar (zil sayacı, günün özeti şeridi)</label>
          <label class="check mt-1"><input type="radio" name="ins-mode" value="komut" id="ins-mode-k"> Komutla: yalnız sen isteyince (Günün özeti penceresi ya da asistana "öneriler" yaz)</label>
        </fieldset>
        <div class="row mt-3"><button type="button" class="btn btn-sm" id="tour-restart">${icon('sparkle')}Tanıtım turunu yeniden başlat</button></div>
      </section>
      <section class="card" id="ai-card">
        <div class="card-head"><h3>Yapay zekâ</h3>${ai.policy.mode === 'kapali' ? '<span class="pill"><span class="dot"></span>Kapalı</span>' : ai.configured ? '<span class="pill pill-ok"><span class="dot"></span>Bağlı</span>' : '<span class="pill pill-warn"><span class="dot"></span>Bağlı değil</span>'}</div>
        ${ai.configured ? `<dl class="kv"><dt>Fikir ve asistan</dt><dd>${esc(ai.model)} <span class="muted xsmall">(${esc(ai.providerLabel)})</span></dd><dt>Bu ay</dt><dd>${ai.budget.spent.toFixed(2).replace('.', ',')} $${ai.budget.monthlyUsd ? ` / ${ai.budget.monthlyUsd} $` : ''}</dd></dl>` : ai.policy.mode === 'kapali' ? '<p class="card-text">Tamamen tokensız kullanım seçili; hiçbir yapay zekâ çağrısı yapılmaz.</p>' : '<p class="card-text">Claude, OpenAI, OpenRouter ya da Gemini anahtarı ekleyerek asistanı çalıştırabilirsin.</p>'}
        <div class="card-actions"><a class="btn btn-primary" href="#/ai/modeller">Sağlayıcılar ve modeller</a><a class="btn" href="#/ai">Modelleri karşılaştır</a><a class="btn" href="#/ai/izin">Kullanım izni</a><a class="btn btn-ghost" href="#/ai/harcama">Harcama</a></div>
      </section>
      <section class="card" id="update-card" ${system.hosted ? 'hidden' : ''}>
        <div class="card-head"><h3>Güncelleme</h3>${system.supervised ? '<span class="pill pill-ok"><span class="dot"></span>Otomatik güncelleme açık</span>' : '<span class="pill pill-warn"><span class="dot"></span>Baslat dosyasıyla açılmadı</span>'}</div>
        <dl class="kv">
          <dt>Sürüm</dt><dd>${esc(system.version)} · <code>${esc(shortSha)}</code></dd>
          <dt>Son güncelleme</dt><dd>${system.updatedAt ? esc(new Date(system.updatedAt).toLocaleString('tr-TR')) : '<span class="muted">Kayıt yok</span>'}</dd>
          <dt>Önceki sürüm</dt><dd>${system.previous ? `<code>${esc((system.previous.sha || 'bilinmiyor').slice(0, 7))}</code> <span class="muted small">(dönülebilir)</span>` : '<span class="muted">Yok</span>'}</dd>
        </dl>
        ${system.skippedSha ? `<div class="notice mt-3"><div><strong>Bir sürüm geri alındı.</strong> <code>${esc(system.skippedSha.slice(0, 7))}</code> sürümü ${system.rolledBackAt ? esc(fmtWhen(system.rolledBackAt)) + ' tarihinde ' : ''}geri alındı; GitHub'da daha yeni bir sürüm çıkana kadar kendiliğinden kurulmaz.</div></div>` : ''}
        <p class="card-text mt-3">Uygulama her açıldığında GitHub'daki son sürümü kontrol edip kendini günceller; güncellemeden önce verilerin yedeğini alır. Yeni sürüm açılamazsa kendiliğinden önceki sürüme döner.</p>
        <div class="card-actions">
          <button class="btn" data-action="check-update">Güncellemeleri kontrol et</button>
          <button class="btn btn-primary" data-action="apply-update" hidden>Güncelle ve yeniden başlat</button>
          ${system.previous && system.supervised ? '<button class="btn btn-ghost" data-action="rollback">Önceki sürüme dön</button>' : ''}
        </div>
        <div id="update-result" class="mt-3"></div>
        <details class="disclosure" ${system.tokenConfigured ? 'open' : ''}>
          <summary>GitHub erişim anahtarı (yalnızca depo özelse gerekir)</summary>
          <form id="token-form" class="stack-sm mt-3">
            <div class="field">
              <label for="gh-token">${system.tokenConfigured ? 'Anahtarı değiştir' : 'Erişim anahtarı'}</label>
              <input class="input" id="gh-token" type="password" autocomplete="off" maxlength="300" placeholder="github_pat_...">
              <span class="hint">GitHub → Settings → Developer settings → Fine-grained tokens: yalnızca bu depo, "Contents: Read-only" izni. Anahtar bu bilgisayarda saklanır.</span>
            </div>
            <div class="row"><button class="btn btn-sm" type="submit">Kaydet</button>${system.tokenConfigured ? '<button class="btn btn-sm btn-danger" type="button" data-action="remove-token">Kaldır</button>' : ''}</div>
          </form>
        </details>
      </section>
      <section class="card" id="drive-card">
        <div class="card-head"><h3>Google Drive</h3>${drive.configured ? '<span class="pill pill-ok"><span class="dot"></span>Bağlı</span>' : '<span class="pill pill-warn"><span class="dot"></span>Bağlı değil</span>'}</div>
        <p class="card-text">Her markanın dosyaları kendi Drive klasörüne gönderilir (klasör linkini markanın <b>Marka kimliği → Profil</b> sayfasında girersin). Bunun için kendi Google hesabında bir kez küçük bir Apps Script yayınlaman gerekiyor; Google Cloud hesabı gerekmez.</p>
        ${drive.configured ? `<dl class="kv mt-3"><dt>Apps Script</dt><dd><code>${esc(drive.urlHint)}</code></dd></dl>` : ''}
        <details class="disclosure" ${drive.configured ? '' : 'open'}>
          <summary>${drive.configured ? 'Kurulum adımları ve kod' : 'Kurulum (bir kez, yaklaşık 3 dakika)'}</summary>
          <ol class="drive-steps small">
            <li><a href="https://script.google.com/home/projects/create" target="_blank" rel="noopener">script.google.com</a>'da yeni bir proje aç (Drive klasörlerinin olduğu Google hesabıyla).</li>
            <li>Açılan sayfadaki kodun hepsini sil, aşağıdaki kodu yapıştır ve kaydet (Ctrl+S).</li>
            <li>Sağ üstte <b>Dağıt → Yeni dağıtım</b> → türü <b>Web uygulaması</b> seç. <b>Yürüten: Ben</b>, <b>Erişimi olan: Herkes</b> → Dağıt.</li>
            <li>Google izin isterse hesabını seç → "Gelişmiş" → "projeye git (güvenli değil)" → İzin ver. (Uyarı, kodu kendin yayınladığın için çıkar.)</li>
            <li>Verilen <b>Web uygulaması URL'sini</b> kopyalayıp aşağıya yapıştır → <b>Bağlan</b>.</li>
          </ol>
          <div class="code-box"><pre id="drive-script" tabindex="0" aria-label="Apps Script kodu">${esc(drive.script)}</pre><button class="btn btn-sm" type="button" data-action="copy-script">Kodu kopyala</button></div>
          <p class="hint mt-2">Koddaki anahtar bu uygulamaya özeldir; kimseyle paylaşma.</p>
        </details>
        <form id="drive-form" class="stack-sm card-section">
          <div class="field">
            <label for="drive-url">${drive.configured ? 'Web uygulaması adresini değiştir' : 'Web uygulaması adresi'}</label>
            <input class="input" id="drive-url" autocomplete="off" placeholder="https://script.google.com/macros/s/…/exec">
            <span class="hint">Bağlan'a basınca uygulama adresi dener; çalışmazsa kaydetmez ve nedenini söyler.</span>
          </div>
          <div class="row"><button class="btn btn-primary btn-sm" type="submit">Bağlan</button>${drive.configured ? '<button class="btn btn-sm btn-danger" type="button" data-action="remove-drive">Bağlantıyı kaldır</button>' : ''}</div>
        </form>
        <div id="drive-result" class="mt-3"></div>
      </section>
      <section class="card" id="stock-card">
        <div class="card-head"><h3>Stok fotoğraf bağlantıları</h3>${stock.providers.some(p => p.connected) ? '<span class="pill pill-ok"><span class="dot"></span>Bağlı</span>' : '<span class="pill pill-warn"><span class="dot"></span>Bağlı değil</span>'}</div>
        <p class="card-text">Post stüdyosundaki Stok panelinde fotoğraf aramak için. Anahtar bir kez girilir ve <b>bütün markalarda</b> geçerlidir; bu bilgisayarda şifreli saklanır, yedeğe girmez. Birini bağlaman yeterli. İkon araması anahtar istemez.</p>
        <div class="stack-sm card-section">${stock.providers.map(p => p.connected
          ? `<div class="row"><span class="grow"><b>${esc(p.label)}</b> <span class="pill pill-ok"><span class="dot"></span>Bağlı</span></span><button class="btn btn-sm btn-danger" type="button" data-action="stock-remove" data-provider="${esc(p.id)}">Bağlantıyı kaldır</button></div>`
          : `<div class="field"><label for="stock-key-${esc(p.id)}">${esc(p.label)} anahtarı</label><div class="row"><input class="input grow" id="stock-key-${esc(p.id)}" type="password" autocomplete="off" placeholder="Anahtarı yapıştır"><button class="btn btn-primary btn-sm" type="button" data-action="stock-connect" data-provider="${esc(p.id)}">Bağlan</button></div><a class="link small" href="${esc(p.keyUrl)}" target="_blank" rel="noopener noreferrer">Ücretsiz anahtar al (${esc(p.label)})</a></div>`).join('')}</div>
      </section>
      <section class="card" id="backup-card">
        <div class="card-head"><h3>Yedekler</h3><span class="pill pill-ok"><span class="dot"></span>Her gün otomatik</span></div>
        <p class="card-text">Markalar, dosyalar, fikirler, takvim, görevler ve notlar her gün kendiliğinden yedeklenir (son ${backupData.keep} gün saklanır). ${system.hosted ? 'Yedekler hesabına özel klasörde saklanır; istediğin yedeği indirebilirsin.' : 'Yedekler bu bilgisayarda <code>data/backups</code> klasöründedir;'} API anahtarların yedeğe girmez.</p>
        <div class="card-actions">
          <button class="btn btn-primary" type="button" data-action="create-backup">Şimdi yedek al</button>
          <label class="btn" for="backup-file">Yedek dosyasından geri yükle</label>
          <input type="file" id="backup-file" accept=".zip,application/zip" class="sr-only">
        </div>
        <div id="backup-result" class="mt-3"></div>
        <div id="backup-list" class="mt-3">${backupRows(backupData.backups)}</div>
        <details class="disclosure" ${backupData.copyDir ? 'open' : ''} ${system.hosted ? 'hidden' : ''}>
          <summary>Yedeklerin bir kopyası başka bir klasöre de gitsin (ör. Google Drive)</summary>
          <form id="copy-form" class="stack-sm mt-3">
            <div class="field">
              <label for="copy-dir">Klasör yolu</label>
              <input class="input" id="copy-dir" value="${esc(backupData.copyDir)}" placeholder="Örn. G:\Drive'ım\İçerik Üretim Yedekleri">
              <span class="hint">Bilgisayarında Google Drive masaüstü uygulaması kuruluysa Drive klasöründe bir klasör aç ve yolunu buraya yapıştır (Dosya Gezgini'nde klasöre sağ tık → "Yol olarak kopyala"). Her yeni yedek oraya da kopyalanır, Drive da buluta taşır. Boş bırakıp kaydedersen kapanır.</span>
            </div>
            ${backupData.copyError ? `<div class="notice notice-error"><div>${esc(backupData.copyError)}</div></div>` : ''}
            <div class="row"><button class="btn btn-sm" type="submit">Kaydet</button></div>
          </form>
        </details>
      </section>
    </div>`;

  view.querySelector('#token-form').addEventListener('submit', async e => {
    e.preventDefault();
    const input = view.querySelector('#gh-token');
    if (!input.value.trim()) return toast('Önce anahtarı yapıştır.', 'error');
    try { await api.saveUpdateToken(input.value); toast('Erişim anahtarı kaydedildi.', 'success'); renderSettings(view); } catch (err) { toast(err.message, 'error'); }
  });

  view.querySelector('#drive-form').addEventListener('submit', async e => {
    e.preventDefault();
    const input = view.querySelector('#drive-url');
    const out = view.querySelector('#drive-result');
    if (!input.value.trim()) return toast('Önce Apps Script adresini yapıştır.', 'error');
    if (/drive\.google\.com\/drive\/folders|drive\.google\.com\/open/i.test(input.value)) {
      view.querySelector('#drive-result').innerHTML = '<div class="notice notice-warn"><div><strong>Bu bir Drive klasör linki.</strong> Buraya Apps Script\'i yayınlayınca verilen <b>web uygulaması adresi</b> (https://script.google.com/macros/s/…/exec) gelir. Klasör linkini markanın Marka kimliği → Profil sayfasındaki "Google Drive klasörü" kutusuna yaz. Yukarıdaki adımları izle: kodu kopyala → script.google.com\'da yeni proje → yapıştır → Dağıt → Web uygulaması → adresi buraya yapıştır.</div></div>';
      return;
    }
    const btn = e.submitter || view.querySelector('#drive-form [type=submit]');
    btn.disabled = true;
    out.innerHTML = '<p class="card-text">Google Drive\'a bağlanılıyor…</p>';
    try {
      const r = await api.saveDrive(input.value);
      await renderSettings(view);
      view.querySelector('#drive-result').innerHTML = `<div class="notice notice-ok"><div><strong>Google Drive bağlandı.</strong> ${r.rootFolder ? esc(r.rootFolder) + ' erişilebilir. ' : ''}Şimdi markanın Marka kimliği → Profil sayfasından Drive klasör linkini ekleyebilirsin.</div></div>`;
    } catch (err) {
      out.innerHTML = `<div class="notice notice-error"><div><strong>Bağlanılamadı.</strong> ${esc(err.message)}</div></div>`;
    } finally { btn.disabled = false; }
  });

  view.querySelector('#copy-form').addEventListener('submit', async e => {
    e.preventDefault();
    try {
      const r = await api.saveBackupSettings({ copyDir: view.querySelector('#copy-dir').value });
      toast(r.copyDir ? (r.copyError ? r.copyError : 'Klasör kaydedildi; son yedek oraya kopyalandı.') : 'Ek kopya kapatıldı.', r.copyError ? 'error' : 'success');
      renderSettings(view);
    } catch (err) { toast(err.message, 'error'); }
  });

  const backupOut = view.querySelector('#backup-result');
  const afterRestore = async r => {
    await refreshBrands();
    await renderSettings(view);
    const c = r.result.counts;
    view.querySelector('#backup-result').innerHTML = `<div class="notice notice-ok"><div><strong>Geri yükleme tamamlandı.</strong> ${c.brands} marka, ${c.contents} içerik, ${c.ideas} fikir, ${c.tasks} görev, ${c.notes} not geri geldi. Önceki hâlin de "Geri yükleme öncesi" yedeği olarak saklandı; istersen ona dönebilirsin.</div></div>`;
  };
  const confirmRestore = (what, run) => openModal({
    title: 'Yedekten geri yükle',
    body: `<p>${what}</p><p class="small muted mt-2">Şu anki markalar, içerikler, görevler, notlar ve dosyalar yedekteki hâliyle <strong>değiştirilir</strong>. Güvenlik için önce şu anki hâlin yedeği alınır. API anahtarların değişmez.</p>`,
    submitLabel: 'Geri yükle',
    onSubmit: async () => {
      backupOut.innerHTML = '<p class="card-text">Geri yükleniyor…</p>';
      try { await afterRestore(await run()); } catch (err) { backupOut.innerHTML = ''; throw err; }
    }
  });

  view.querySelector('#theme-card').addEventListener('click', e => { const b = e.target.closest('[data-theme-set]'); if (!b) return; setTheme(b.dataset.themeSet); view.querySelectorAll('[data-theme-set]').forEach(x => { x.classList.toggle('active', x === b); x.setAttribute('aria-checked', String(x === b)); }); });
  mountRemote(view.querySelector('#remote-card'));
  view.querySelector('#profile-form').addEventListener('submit', async e => {
    e.preventDefault();
    const fd = new FormData(e.target);
    try { await api.saveProfile({ managerName: fd.get('managerName'), managerTitle: fd.get('managerTitle') }); toast('Profil kaydedildi.', 'success'); } catch (err) { toast(err.message, 'error'); }
  });
  view.querySelector('#tour-restart').addEventListener('click', async () => { const { startTour } = await import('../tour.js'); location.hash = '#/'; setTimeout(startTour, 700); });
  api.insights().then(r => { const el = view.querySelector(r.mode === 'komut' ? '#ins-mode-k' : '#ins-mode-p'); if (el) el.checked = true; }).catch(() => {});
  view.querySelectorAll('[name="ins-mode"]').forEach(el => el.addEventListener('change', async () => {
    try { await api.setInsightMode(el.value); toast(el.value === 'komut' ? 'Komutla mod: uyarılar yalnız istenince görünür.' : 'Proaktif mod: uyarılar kendiliğinden öne çıkar.', 'success'); } catch (err) { toast(err.message, 'error'); }
  }));
  view.querySelector('#rm-summary').addEventListener('change', e => { setReminderPrefs({ summary: e.target.checked }); toast('Kaydedildi.', 'success'); });
  view.querySelector('#rm-tasks').addEventListener('change', e => { setReminderPrefs({ tasks: e.target.checked }); toast('Kaydedildi.', 'success'); });
  view.querySelector('#rm-sound').addEventListener('change', e => { setReminderPrefs({ sound: e.target.checked }); toast(e.target.checked ? 'Ses efektleri açık.' : 'Ses efektleri kapalı.', 'success'); });
  view.querySelector('#rm-notify').addEventListener('change', async e => {
    if (e.target.checked && Notification.permission !== 'granted') {
      const p = await Notification.requestPermission();
      if (p !== 'granted') { e.target.checked = false; return toast('Tarayıcı bildirim iznini vermedi; tarayıcı ayarlarından açabilirsin.', 'error', 6000); }
    }
    setReminderPrefs({ notify: e.target.checked });
    toast(e.target.checked ? 'Bildirimler açıldı.' : 'Bildirimler kapatıldı.', 'success');
  });
  view.querySelector('#backup-file').addEventListener('change', e => {
    const file = e.target.files[0];
    e.target.value = '';
    if (!file) return;
    confirmRestore(`<strong>${esc(file.name)}</strong> dosyasındaki yedek geri yüklensin mi?`, () => api.restoreBackupFile(file));
  });

  view.onclick = async e => {
    const btn = e.target.closest('[data-action]');
    if (!btn) return;
    const backupName = btn.closest('[data-name]') ? btn.closest('[data-name]').dataset.name : null;
    if (btn.dataset.action === 'copy-script') {
      try { await navigator.clipboard.writeText(view.querySelector('#drive-script').textContent); toast('Kod kopyalandı.', 'success'); }
      catch { toast('Kopyalanamadı; kodu seçip Ctrl+C ile kopyala.', 'error'); }
      return;
    }
    if (btn.dataset.action === 'stock-connect') {
      const v = (view.querySelector(`#stock-key-${btn.dataset.provider}`) || {}).value || '';
      if (!v.trim()) return toast('Önce anahtarı yapıştır.', 'error');
      try { await busy(btn, () => api.stockSetKey(btn.dataset.provider, v.trim())); toast('Bağlandı; bütün markalarda Stok panelinde fotoğraf aranabilir.', 'success'); renderSettings(view); } catch (err) { toast(err.message, 'error'); }
      return;
    }
    if (btn.dataset.action === 'stock-remove') {
      if (!confirm('Bu stok fotoğraf bağlantısı kaldırılsın mı? Daha önce indirdiğin fotoğraflar kütüphanede kalır.')) return;
      try { await api.stockClearKey(btn.dataset.provider); toast('Bağlantı kaldırıldı.', 'success'); renderSettings(view); } catch (err) { toast(err.message, 'error'); }
      return;
    }
    if (btn.dataset.action === 'remove-drive') {
      if (!confirm('Google Drive bağlantısı kaldırılsın mı? Markaların klasör linkleri silinmez; yeniden bağlanınca kaldığı yerden devam eder.')) return;
      try { await api.removeDrive(); toast('Drive bağlantısı kaldırıldı.', 'success'); renderSettings(view); } catch (err) { toast(err.message, 'error'); }
      return;
    }
    if (btn.dataset.action === 'create-backup') {
      btn.disabled = true;
      try {
        const r = await api.createBackup();
        view.querySelector('#backup-list').innerHTML = backupRows(r.backups);
        toast('Yedek alındı.', 'success');
        if (r.copyError) toast(r.copyError, 'error');
      } catch (err) { toast(err.message, 'error'); } finally { btn.disabled = false; }
      return;
    }
    if (btn.dataset.action === 'restore-backup') {
      confirmRestore(`<strong>${esc(btn.closest('tr').cells[0].textContent)}</strong> tarihli yedek geri yüklensin mi?`, () => api.restoreBackup(backupName));
      return;
    }
    if (btn.dataset.action === 'delete-backup') {
      if (!confirm('Bu yedek silinsin mi? Bu işlem geri alınamaz.')) return;
      try { const r = await api.deleteBackup(backupName); view.querySelector('#backup-list').innerHTML = backupRows(r.backups); toast('Yedek silindi.', 'success'); } catch (err) { toast(err.message, 'error'); }
      return;
    }
    if (btn.dataset.action === 'rollback') {
      if (!confirm('Önceki sürüme dönülsün mü? Uygulama birkaç saniye içinde yeniden başlar. Verilerin etkilenmez.')) return;
      btn.disabled = true;
      const upd = view.querySelector('#update-result');
      upd.innerHTML = '<p class="card-text">Önceki sürüme dönülüyor ve uygulama yeniden başlatılıyor…</p>';
      try { await api.rollback(); await waitForRestart(upd); } catch (err) { upd.innerHTML = `<div class="notice notice-error"><div>${esc(err.message)}</div></div>`; btn.disabled = false; }
      return;
    }
    const upd = view.querySelector('#update-result');
    if (btn.dataset.action === 'check-update') {
      btn.disabled = true;
      upd.innerHTML = '<p class="card-text">GitHub kontrol ediliyor…</p>';
      try {
        const r = await api.checkUpdate();
        const apply = view.querySelector('[data-action="apply-update"]');
        apply.hidden = !(r.available || r.skipped) || !system.supervised;
        apply.dataset.force = r.skipped ? '1' : '';
        apply.textContent = r.skipped ? 'Yine de güncelle' : 'Güncelle ve yeniden başlat';
        upd.innerHTML = r.available
          ? `<div class="notice notice-info"><div><strong>Yeni sürüm var</strong> (${esc(r.latest.slice(0, 7))}). ${system.supervised ? 'Güncelleyince uygulama birkaç saniye içinde kendini yeniden başlatır.' : 'Güncellemek için pencereyi kapatıp Baslat dosyasına çift tıkla.'}</div></div>`
          : r.skipped
            ? `<div class="notice"><div><strong>GitHub'daki son sürüm (${esc(r.latest.slice(0, 7))}) daha önce geri alınmıştı.</strong> Daha yeni bir sürüm çıkınca kendiliğinden güncellenir. Sorunun düzeldiğini biliyorsan yine de kurabilirsin.</div></div>`
            : '<div class="notice notice-ok"><div><strong>Uygulama güncel.</strong> En son sürümü kullanıyorsun.</div></div>';
      } catch (err) {
        upd.innerHTML = `<div class="notice notice-error"><div><strong>Kontrol edilemedi.</strong> ${esc(err.message)}</div></div>`;
      } finally { btn.disabled = false; }
      return;
    }
    if (btn.dataset.action === 'apply-update') {
      btn.disabled = true;
      upd.innerHTML = '<p class="card-text">Uygulama yeniden başlatılıyor ve güncelleniyor… (yarım dakika sürebilir)</p>';
      try {
        await api.restart(btn.dataset.force === '1');
        await waitForRestart(upd);
      } catch (err) {
        upd.innerHTML = `<div class="notice notice-error"><div>${esc(err.message)}</div></div>`;
        btn.disabled = false;
      }
      return;
    }
    if (btn.dataset.action === 'remove-token') {
      try { await api.removeUpdateToken(); toast('Erişim anahtarı kaldırıldı.', 'success'); renderSettings(view); } catch (err) { toast(err.message, 'error'); }
      return;
    }
  };
}

// Telefondan / her yerden erişim: şifre, Cloudflare tüneli, QR kod. Ayarlar yalnız bilgisayardan değiştirilir.
const TUNNEL_LABEL = { kapali: 'Tünel kapalı', baslatiliyor: 'Tünel açılıyor…', acik: 'Açık', yok: 'cloudflared kurulu değil', hata: 'Tünel hatası' };
async function mountRemote(card) {
  const body = card.querySelector('#rm-body');
  const pill = card.querySelector('#rm-pill');
  let st;
  try { st = await api.remote(); } catch (err) { body.innerHTML = `<p class="small muted">${esc(err.message)}</p>`; return; }
  // Özellik şimdilik kapalı: kart gösterilmez (ayarlar ve şifre silinmez)
  if (st.available === false) { card.remove(); return; }
  const t = st.tunnel;
  pill.innerHTML = st.enabled ? (t.status === 'acik' ? '<span class="pill pill-ok"><span class="dot"></span>Açık</span>' : '<span class="pill pill-warn"><span class="dot"></span>Açık · tünel bekliyor</span>') : '<span class="pill"><span class="dot"></span>Kapalı</span>';
  if (st.remoteClient) {
    body.innerHTML = `<p class="small">Şu an telefondan (uzaktan) bağlısın. Şifre ve tünel ayarları güvenlik için yalnız bilgisayardan değiştirilir; API anahtarları, yedekler ve güncelleme de öyle.</p><div class="row mt-2"><button type="button" class="btn btn-sm" id="rm-logout">Çıkış yap</button></div>`;
    body.querySelector('#rm-logout').onclick = async () => { try { await api.remoteLogout(); } catch { /* yine de çık */ } location.href = '/giris'; };
    return;
  }
  body.innerHTML = `
    <p class="small muted">Uygulamayı telefondan, evden uzaktayken de kullan. Bilgisayar açık ve uygulama çalışıyor olmalı. Bağlantı Cloudflare'in ücretsiz tüneliyle şifreli (https) kurulur; giriş için burada belirlediğin şifre sorulur. API anahtarları, yedekler ve güncelleme telefondan değiştirilemez.</p>
    <form id="rm-form" class="stack-sm mt-2">
      <div class="form-grid">
        <div class="field"><label for="rm-pass">${st.hasPassword ? 'Yeni şifre (değiştirmek için)' : 'Şifre'}</label><input class="input" id="rm-pass" type="password" autocomplete="new-password" minlength="${st.minPassword}" maxlength="200" placeholder="En az ${st.minPassword} karakter"></div>
        <div class="field"><span class="field-label">Seçenekler</span>
          <label class="check"><input type="checkbox" id="rm-on" ${st.enabled ? 'checked' : ''}> Telefondan erişime izin ver</label>
          <label class="check mt-1"><input type="checkbox" id="rm-auto" ${st.autoTunnel ? 'checked' : ''}> Uygulama açılınca tüneli kendiliğinden başlat</label></div>
      </div>
      <div class="row"><button type="submit" class="btn btn-sm btn-primary">Kaydet</button>${st.sessions ? `<button type="button" class="btn btn-sm btn-ghost" id="rm-revoke">Açık oturumları kapat (${st.sessions})</button>` : ''}</div>
    </form>
    ${st.enabled ? `<div class="card-section mt-3">
      <div class="row-between"><b>Tünel: ${esc(TUNNEL_LABEL[t.status] || t.status)}</b>
        ${t.status === 'acik' || t.status === 'baslatiliyor' ? '<button type="button" class="btn btn-sm" data-tunnel="stop">Tüneli kapat</button>' : '<button type="button" class="btn btn-sm btn-primary" data-tunnel="start">Tüneli başlat</button>'}</div>
      ${t.status === 'acik' ? `<div class="rm-link mt-2"><canvas id="rm-qr" width="180" height="180" aria-label="Telefon adresi QR kodu"></canvas><div class="grow"><p class="small">Telefonun kamerasıyla QR kodu okut ya da adresi aç:</p><p class="strong small rm-url">${esc(t.url)}</p><button type="button" class="btn btn-sm" id="rm-copy">Adresi kopyala</button><p class="xsmall muted mt-2">Adres tünel her açıldığında değişir. Telefonda ana ekrana ekleyebilirsin; adres değişince QR'ı yeniden okut.</p></div></div>` : ''}
      ${t.status === 'yok' ? `<div class="notice notice-warn mt-2"><div><b>Önce cloudflared'ı bir kez kur</b> (Cloudflare'in ücretsiz, resmî aracı; hesap gerekmez):<br>Başlat menüsüne <b>cmd</b> yaz, açılan pencereye şunu yapıştırıp Enter'a bas:<br><code>winget install --id Cloudflare.cloudflared</code><br>Kurulum bitince uygulamayı kapatıp yeniden aç ve "Tüneli başlat"a bas.</div></div>` : ''}
      ${t.status === 'hata' && t.error ? `<p class="small field-error mt-2">${esc(t.error)}</p>` : ''}
    </div>` : ''}`;
  const qr = body.querySelector('#rm-qr');
  if (qr) { try { const m = qrMatrix(t.url); drawQr(qr.getContext('2d'), m, 0, 0, 180); } catch { qr.remove(); } }
  body.querySelector('#rm-form').onsubmit = async e => {
    e.preventDefault();
    const password = body.querySelector('#rm-pass').value;
    try {
      await api.saveRemote({ password, enabled: body.querySelector('#rm-on').checked, autoTunnel: body.querySelector('#rm-auto').checked });
      toast('Telefondan erişim ayarları kaydedildi.', 'success');
      mountRemote(card);
    } catch (err) { toast(err.message, 'error'); }
  };
  const rv = body.querySelector('#rm-revoke');
  if (rv) rv.onclick = async () => { try { await api.remoteRevoke(); toast('Bütün telefon oturumları kapatıldı.', 'success'); mountRemote(card); } catch (err) { toast(err.message, 'error'); } };
  const cp = body.querySelector('#rm-copy');
  if (cp) cp.onclick = async () => { try { await navigator.clipboard.writeText(t.url); toast('Adres kopyalandı.', 'success'); } catch { toast('Kopyalanamadı; adresi elle seç.', 'error'); } };
  const tb = body.querySelector('[data-tunnel]');
  if (tb) tb.onclick = async () => {
    tb.disabled = true;
    try {
      await api.remoteTunnel(tb.dataset.tunnel);
      // Tünel adresi birkaç saniyede gelir
      for (let i = 0; i < 20; i++) { const s2 = await api.remote(); if (s2.tunnel.status !== 'baslatiliyor') break; await new Promise(r => setTimeout(r, 1000)); }
      mountRemote(card);
    } catch (err) { toast(err.message, 'error'); tb.disabled = false; }
  };
}
