// LinkedIn İçerik Stüdyosu: kaynak analizi (URL, metin, PDF/TXT, mevcut içerik) → 3 farklı açı → adım adım
// kullanıcının dilini ve somut verilerini koruyan LinkedIn paylaşımı → format önerisi → strateji ve durum takibi.
import { newId, now, badRequest, notFound, parseJson, text } from '../lib/http.js';
import { extractDocumentText } from '../lib/pdfText.js';
import { polish } from './reels/rules.js';
import { LINKEDIN_LIMITS, LINKEDIN_VOICES, checkLinkedin } from './linkedin.js';

export const LI_SOURCE_TYPES = {
  url: 'Blog / Web / Makale Bağlantısı',
  text: 'Doğrudan Yazılan Metin',
  pdf: 'PDF / Doküman',
  post: 'Post Tasarımı',
  prompt: 'Reels Senaryosu',
  content: 'Takvim İçeriği',
  idea: 'İçerik Fikri'
};

export const LI_ITEM_STATUSES = {
  fikir_olusturuldu: 'Fikirler oluşturuldu',
  yazim_asamasinda: 'Yazım aşamasında',
  duzenleme_bekliyor: 'Düzenleme bekliyor',
  format_secildi: 'Format seçildi',
  paylasima_hazir: 'Paylaşıma hazır',
  tamamlandi: 'Tamamlandı'
};

export const LI_FORMATS = {
  duz_metin: { label: 'Düz metin', desc: 'Yalnızca yazı; kişisel deneyim ve düşünce ağırlıklı paylaşımlarda yüksek okunma.' },
  gorselli: { label: 'Görselli paylaşım', desc: 'Metne eşlik eden tek bir kapak görseli veya afiş tasarımı.' },
  carousel: { label: 'Carousel (PDF Belge)', desc: 'Konuyu 4-7 slayta bölerek adım adım anlatan kaydırılabilir LinkedIn belgesi.' },
  infografik: { label: 'İnfografik', desc: 'Veri, süreç veya karşılaştırmaları tek görselde özetleyen bilgi grafiği.' },
  kisisel_hikaye: { label: 'Kişisel hikâye', desc: 'Samimi, deneyim ve öğrenilen ders odaklı anlatım.' }
};

const cleanTags = v => [...new Set((Array.isArray(v) ? v : String(v || '').split(/[\s,]+/)).map(h => polish(String(h)).replace(/^#*/, '').replace(/\s+/g, '')).filter(h => h.length > 1).map(h => '#' + h.slice(0, 40)))];

function chunkText(raw, maxChunk = 6000) {
  const s = String(raw || '').trim();
  if (s.length <= maxChunk) return [s];
  const paras = s.split(/\n{2,}/);
  const chunks = [];
  let cur = '';
  for (const p of paras) {
    if ((cur + '\n\n' + p).length > maxChunk && cur) {
      chunks.push(cur.trim());
      cur = p;
    } else {
      cur = cur ? `${cur}\n\n${p}` : p;
    }
  }
  if (cur.trim()) chunks.push(cur.trim());
  return chunks.slice(0, 6);
}

export function createLinkedinStudioService({ db, ai, brands, posts, prompts, workspace, siteReader, ideas }) {
  const toSource = r => ({
    id: r.id, brandId: r.brand_id, type: r.type, typeLabel: LI_SOURCE_TYPES[r.type] || r.type,
    title: r.title, url: r.url, rawText: r.raw_text, analysis: parseJson(r.analysis_json, {}),
    status: r.status, refId: r.ref_id, createdAt: r.created_at, updatedAt: r.updated_at
  });

  const toItem = r => {
    const hashtags = parseJson(r.hashtags_json, []);
    return {
      id: r.id, brandId: r.brand_id, sourceId: r.source_id,
      angleTitle: r.angle_title, angleSummary: r.angle_summary, angleType: r.angle_type,
      status: r.status, statusLabel: LI_ITEM_STATUSES[r.status] || r.status,
      voice: r.voice || 'sirket', person: r.person || '',
      draftTitle: r.draft_title || '', draftText: r.draft_text || '', hashtags,
      issues: r.draft_text ? checkLinkedin(r.draft_text, hashtags) : [],
      recommendedFormat: r.recommended_format || 'duz_metin',
      selectedFormat: r.selected_format || '',
      formatReason: r.format_reason || '',
      strategy: parseJson(r.strategy_json, {}),
      contentId: r.content_id || null, postId: r.post_id || null,
      chat: parseJson(r.chat_json, []),
      createdAt: r.created_at, updatedAt: r.updated_at
    };
  };

  const getSource = (brandId, sid) => {
    const r = db.prepare('SELECT * FROM linkedin_sources WHERE id = ? AND brand_id = ?').get(String(sid), brandId);
    if (!r) throw notFound('Kaynak bulunamadı.');
    return r;
  };
  const getItem = (brandId, iid) => {
    const r = db.prepare('SELECT * FROM linkedin_items WHERE id = ? AND brand_id = ?').get(String(iid), brandId);
    if (!r) throw notFound('LinkedIn içeriği bulunamadı.');
    return r;
  };

  function existingRefText(brandId, type, refId) {
    if (type === 'post') {
      const p = db.prepare('SELECT title, data FROM posts WHERE id = ? AND brand_id = ?').get(String(refId), brandId);
      if (!p) throw notFound('Post tasarımı bulunamadı.');
      const d = parseJson(p.data, {});
      const lines = (d.slides || []).map((s, i) => `${i + 1}. slayt: ${(s.layers || []).filter(l => l.type === 'text').map(l => String(l.text || '').trim()).filter(Boolean).join(' — ')}`);
      return { title: p.title, text: `${lines.join('\n')}${d.caption ? `\n\nAçıklama:\n${d.caption}` : ''}`.trim() };
    }
    if (type === 'prompt') {
      const p = prompts.get(brandId, refId);
      const pl = p.plan || {};
      const lines = (pl.scenes || []).map((s, i) => `${i + 1}. sahne: ${s.line || ''}`).join('\n');
      return { title: p.title, text: `${pl.punchline ? `Ana fikir: ${pl.punchline}\n` : ''}${lines}${pl.caption ? `\n\nAçıklama:\n${pl.caption}` : ''}`.trim() };
    }
    if (type === 'content') {
      const c = workspace.getContent(refId);
      if (c.brandId !== brandId) throw notFound('İçerik bulunamadı.');
      return { title: c.title, text: `${c.notes ? `${c.notes}\n` : ''}${c.caption || c.title}`.trim() };
    }
    if (type === 'idea') {
      const i = db.prepare('SELECT title, description FROM ideas WHERE id = ? AND brand_id = ?').get(String(refId), brandId);
      if (!i) throw notFound('Fikir bulunamadı.');
      return { title: i.title, text: `${i.title}${i.description ? `\n\n${i.description}` : ''}` };
    }
    throw badRequest('Geçersiz kaynak türü.');
  }

  return {
    statuses: LI_ITEM_STATUSES,
    formats: LI_FORMATS,
    sourceTypes: LI_SOURCE_TYPES,

    list(brandId) {
      const b = brands.get(brandId);
      const sources = db.prepare('SELECT * FROM linkedin_sources WHERE brand_id = ? ORDER BY updated_at DESC').all(b.id).map(toSource);
      const items = db.prepare('SELECT * FROM linkedin_items WHERE brand_id = ? ORDER BY updated_at DESC').all(b.id).map(toItem);
      return { sources, items, statuses: LI_ITEM_STATUSES, formats: LI_FORMATS, sourceTypes: LI_SOURCE_TYPES };
    },

    async addSource(brandId, body = {}) {
      const b = brands.get(brandId);
      const type = String(body.type || 'text').trim();
      if (!LI_SOURCE_TYPES[type]) throw badRequest('Geçersiz kaynak türü.');
      let title = text(body.title, { field: 'Başlık', max: 160 }) || '';
      let url = '';
      let rawText = '';
      let refId = '';

      if (type === 'url') {
        const rawUrl = String(body.url || '').trim();
        let parsed = null;
        try { parsed = new URL(/^https?:\/\//i.test(rawUrl) ? rawUrl : 'https://' + rawUrl); } catch {}
        const isRootSite = body.scanSite || (parsed && (!parsed.pathname || parsed.pathname === '/'));
        if (isRootSite && siteReader.read) {
          const site = await siteReader.read(rawUrl);
          url = site.url;
          if (!title) title = (site.name || site.title || (parsed && parsed.hostname) || 'Web sitesi').slice(0, 160);
          rawText = [site.name ? `ŞİRKET / SİTE: ${site.name}` : '', site.description || '', site.text || ''].filter(Boolean).join('\n\n').slice(0, 45000);
        } else {
          const page = await siteReader.readArticle(rawUrl);
          url = page.url;
          if (!title) title = page.title.slice(0, 160);
          rawText = `${page.title}\n${page.description ? page.description + '\n\n' : ''}${page.text}`.trim().slice(0, 45000);
        }
      } else if (type === 'pdf') {
        const b64 = String(body.fileBase64 || '').replace(/^data:[^;]+;base64,/, '');
        if (!b64) throw badRequest('Lütfen bir PDF veya metin dosyası seç.');
        const buf = Buffer.from(b64, 'base64');
        rawText = extractDocumentText(buf, body.fileName || 'belge.pdf');
        if (!title) title = String(body.fileName || 'Yüklenen belge').replace(/\.[^.]+$/, '').slice(0, 160);
      } else if (['post', 'prompt', 'content', 'idea'].includes(type)) {
        refId = String(body.refId || '').trim();
        if (!refId) throw badRequest('Lütfen mevcut içeriklerden birini seç.');
        const ex = existingRefText(b.id, type, refId);
        if (!title) title = ex.title.slice(0, 160);
        rawText = ex.text.slice(0, 45000);
      } else {
        rawText = String(body.text || '').trim().slice(0, 45000);
        if (rawText.length < 20) throw badRequest('Lütfen en az birkaç cümlelik metin yaz.');
        if (!title) title = rawText.split(/\n|[.!?]/)[0].trim().slice(0, 80) || 'Yazılı kaynak';
      }

      const id = newId();
      const ts = now();
      db.prepare(`INSERT INTO linkedin_sources (id, brand_id, type, title, url, raw_text, analysis_json, status, ref_id, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, '{}', 'analiz_bekliyor', ?, ?, ?)`)
        .run(id, b.id, type, title, url, rawText, refId, ts, ts);
      return { source: toSource(getSource(b.id, id)) };
    },

    removeSource(brandId, sid) {
      const b = brands.get(brandId);
      const s = getSource(b.id, sid);
      db.prepare('DELETE FROM linkedin_sources WHERE id = ?').run(s.id);
    },

    async analyzeSource(brandId, sid, { modelRef = null } = {}) {
      const b = brands.get(brandId);
      const src = getSource(b.id, sid);
      const existing = db.prepare('SELECT angle_title FROM linkedin_items WHERE source_id = ?').all(src.id).map(x => x.angle_title);
      const chunks = chunkText(src.raw_text, 6000);
      let digest = src.raw_text;
      if (chunks.length > 1) {
        const partSummaries = [];
        for (let i = 0; i < chunks.length; i++) {
          const pr = await ai.run({
            task: 'yazim', brandId: b.id, modelRef, temperature: 0.2,
            prompt: `Aşağıdaki uzun kaynağın ${i + 1}/${chunks.length}. bölümündeki TÜM somut verileri, sayıları, tarihleri, özgün cümleleri ve ana fikirleri kaybetmeden maddeler hâlinde özetle (kaynakta olmayan hiçbir şey ekleme):\n\n${chunks[i]}`
          });
          partSummaries.push(String(pr.text || pr.output || '').trim());
        }
        digest = partSummaries.join('\n\n---\n\n');
      }

      const prompt = [
        `Sen '${b.name}' markasının LinkedIn içerik stratejistisin.`,
        'GÖREV: Aşağıdaki kaynağı incele ve içindeki gerçek başlık ve konu çeşitliliğine göre LinkedIn paylaşım fikirleri çıkar.',
        existing.length ? `ÖNEMLİ — DAHA ÖNCE ÜRETİLEN FİKİRLER (bunları TEKRARLAMA, farklı açılar öner):\n- ${existing.join('\n- ')}` : '',
        'ADET VE ODAK KURALLARI:',
        "- Sabit bir sayıya (ör. 3'e) zorlama! Metnin uzunluğuna değil, içindeki gerçek konu ve başlık sayısına bak.",
        '- Kaynak uzun olsa bile tek bir ana başlık/fikir etrafında dönüyorsa yalnızca 1 güçlü fikir çıkar.',
        '- Kaynak kısa olsa bile içinde birden fazla farklı başlık, ürün özelliği veya deneyim noktası varsa her biri için ayrı fikir çıkar (en az 1, en fazla 8 fikir).',
        '- Eğer kaynak bir şirket/ürün web sitesi ise "Bu web sitesine ve şirkete göre şu LinkedIn paylaşımlarını düşündüm" yaklaşımıyla şirketin değer önerisini, hedef kitlesini ve somut çözümlerini öne çıkaran fikirler üret.',
        '- Yalnızca kaynakta bulunan gerçek bilgilere, sayılara, isimlere ve düşüncelere sadık kal; uydurma.',
        '- "quotes" alanına kaynaktan doğrudan alıntılanabilecek özgün ifadeleri yaz.',
        '',
        `KAYNAK BAŞLIĞI: ${src.title}`,
        `KAYNAK METNİ:\n${digest.slice(0, 14000)}`,
        '',
        'Sadece şu JSON biçiminde yanıt ver:',
        JSON.stringify({
          summary: 'Kaynağın 2 cümlelik özeti',
          keyFacts: ['Somut bilgi 1', 'Somut bilgi 2'],
          quotes: ['Kaynaktaki özgün ifade 1'],
          angles: [
            { title: 'Açı başlığı 1', summary: 'Bu paylaşımda ne anlatılacağı (1-2 cümle)', type: 'Ana konu' }
          ]
        })
      ].filter(Boolean).join('\n\n');

      const r = await ai.run({ task: 'yazim', brandId: b.id, prompt, json: true, modelRef, temperature: 0.5 });
      const o = r.output || {};
      const angles = (Array.isArray(o.angles) ? o.angles : []).filter(a => a && a.title).slice(0, 8);
      if (!angles.length) throw badRequest('Kaynaktan paylaşım fikri çıkarılamadı. Tekrar dene.');

      const analysis = {
        summary: polish(o.summary || '').slice(0, 600),
        keyFacts: (Array.isArray(o.keyFacts) ? o.keyFacts : []).map(x => polish(x)).filter(Boolean).slice(0, 8),
        quotes: (Array.isArray(o.quotes) ? o.quotes : []).map(x => polish(x)).filter(Boolean).slice(0, 6)
      };
      const ts = now();
      db.prepare("UPDATE linkedin_sources SET analysis_json = ?, status = 'fikirler_olusturuldu', updated_at = ? WHERE id = ?")
        .run(JSON.stringify(analysis), ts, src.id);

      const created = [];
      for (const a of angles) {
        const iid = newId();
        const chat = [{ role: 'assistant', text: `Bu kaynaktan "${polish(a.title)}" açısını seçtik. Hazırsan bu açıyı senin üslubunla LinkedIn paylaşımına dönüştüreyim.`, at: ts }];
        db.prepare(`INSERT INTO linkedin_items (id, brand_id, source_id, angle_title, angle_summary, angle_type, status, chat_json, created_at, updated_at)
          VALUES (?, ?, ?, ?, ?, ?, 'fikir_olusturuldu', ?, ?, ?)`)
          .run(iid, b.id, src.id, polish(a.title).slice(0, 140), polish(a.summary || '').slice(0, 500), polish(a.type || '').slice(0, 60), JSON.stringify(chat), ts, ts);
        created.push(toItem(getItem(b.id, iid)));
      }

      return {
        source: toSource(getSource(b.id, src.id)),
        items: created,
        assistantPrompt: created.length === 1
          ? `Bu kaynaktan 1 odaklı LinkedIn paylaşımı çıkardım. Hazırsan bu fikirle başlayalım.`
          : `Bu kaynaktan ${created.length} farklı LinkedIn paylaşım fikri çıkardım. Hangisiyle başlayalım? İstersen beğendiklerini fikir havuzuna da kaydedebilirsin.`
      };
    },

    saveToPool(brandId, iid) {
      const b = brands.get(brandId);
      const item = getItem(b.id, iid);
      const title = String(item.angle_title || '').trim();
      const dup = db.prepare('SELECT id FROM ideas WHERE brand_id = ? AND lower(title) = lower(?) AND archived = 0').get(b.id, title);
      if (dup) return { idea: { id: dup.id, title }, alreadySaved: true };
      const idea = ideas.create(b.id, {
        title,
        description: item.angle_summary || '',
        category: 'bilgilendirici',
        format: 'linkedin'
      }, 'linkedin-studio');
      return { idea, alreadySaved: false };
    },

    async generateDraft(brandId, iid, { voice = 'sirket', person = '', instruction = '', modelRef = null } = {}) {
      const b = brands.get(brandId);
      if (!LINKEDIN_VOICES[voice]) throw badRequest('Geçersiz ses seçimi.');
      const item = getItem(b.id, iid);
      const src = item.source_id ? getSource(b.id, item.source_id) : null;
      const analysis = src ? parseJson(src.analysis_json, {}) : {};
      const who = String(person || '').trim().slice(0, 120);

      // Gerçek hesap performans verisi varsa strateji notuna ekle (yoksa uydurma)
      let perfNote = 'Hesabında henüz kayıtlı LinkedIn performans verisi yok; öneriler genel LinkedIn kullanım eğilimlerine dayanır.';
      try {
        const pRows = db.prepare("SELECT metrics FROM perf_entries WHERE brand_id = ? AND kind = 'linkedin'").all(b.id);
        if (pRows.length > 0) {
          const avgEng = Math.round(pRows.reduce((s, r) => {
            const m = parseJson(r.metrics, {});
            return s + Number(m.engagement || m.etkilesim || ((Number(m.likes || 0) + Number(m.comments || 0) + Number(m.shares || 0))) || 0);
          }, 0) / pRows.length);
          perfNote = `Hesabındaki ${pRows.length} geçmiş LinkedIn paylaşımında ortalama etkileşim: ${avgEng}.`;
        }
      } catch {}

      const prompt = [
        `Sen '${b.name}' markasının LinkedIn editörüsün. Görevin kullanıcının kendi fikrini ve bilgisini koruyarak profesyonel ama insani bir LinkedIn paylaşımına dönüştürmektir.`,
        'MARKA HAFIZASI:', brands.memory(b.id, { task: 'metin' }),
        voice === 'kisisel'
          ? `SES: ${who ? `${who} adına` : 'Kurucu/yönetici adına'}, birinci tekil şahıs ("ben", "ekibimizle"). Gerçek bir insanın deneyimini ve düşüncesini paylaşması gibi samimi ve doğal.`
          : 'SES: Şirket sayfası, birinci çoğul şahıs ("biz"). Profesyonel, güven veren ve içgörü odaklı.',
        'SADECE BU AÇIYA ODAKLAN:',
        `Başlık: ${item.angle_title}`,
        item.angle_summary ? `Odak: ${item.angle_summary}` : '',
        src ? `KAYNAK METNİ (kullanıcının cümlelerini, sayılarını, tarihlerini, teknik bilgilerini AYNEN koru; kaynakta olmayan istatistik/deneyim/iddia ASLA ekleme):\n${src.raw_text.slice(0, 10000)}` : '',
        (analysis.quotes && analysis.quotes.length) ? `KAYNAKTAN ÖZGÜN İFADELER: ${analysis.quotes.join(' | ')}` : '',
        instruction ? `KULLANICININ EK İSTEĞİ: ${instruction}` : '',
        'YAZIM KURALLARI:',
        `- İlk satır kanca: en fazla ${LINKEDIN_LIMITS.fold - 50} karakter; merak uyandıran net giriş.`,
        '- 1-3 cümlelik kısa paragraflar, aralarında boş satır. Yapay zekâ klişelerinden ("hızla değişen dünyada", "oyun değiştirici" vb.) kesinlikle uzak dur.',
        `- Toplam ${LINKEDIN_LIMITS.target[0]}-${LINKEDIN_LIMITS.target[1]} karakter. Hashtag'leri metnin içine koyma, sadece "hashtags" dizisinde ver (3-5 adet).`,
        '- Ayrıca içeriğe en uygun paylaşım formatını (duz_metin, gorselli, carousel, infografik, kisisel_hikaye) ve nedenini öner; paylaşım günü/saat aralığı, hedef kitle, giriş ve kapanış stratejisi ver.',
        '',
        'Sadece şu JSON biçiminde yanıt ver:',
        JSON.stringify({
          title: 'Kısa takvim başlığı',
          text: 'Kanca satırı\n\nKısa paragraflar...\n\nTartışma sorusu?',
          hashtags: ['#ornek1', '#ornek2', '#ornek3'],
          recommendedFormat: 'duz_metin',
          formatReason: 'Bu paylaşım için düz metin formatını öneriyorum; çünkü...',
          strategy: {
            day: 'Salı veya Çarşamba',
            timeRange: '08:30 – 10:30',
            audience: 'Hedef kitle tanımı',
            hookTip: 'Giriş önerisi',
            closingTip: 'Yorum/etkileşim için kapanış önerisi'
          },
          assistantNote: 'Metni hazırladım; istersen doğrudan düzenleyebilir veya değiştirmemi istediğin yeri söyleyebilirsin.'
        })
      ].filter(Boolean).join('\n\n');

      const r = await ai.run({ task: 'yazim', brandId: b.id, prompt, json: true, modelRef, temperature: 0.6 });
      const o = r.output || {};
      const body = String(o.text || '').replace(/\r/g, '').replace(/\n{3,}/g, '\n\n').trim().slice(0, LINKEDIN_LIMITS.max);
      if (!body) throw badRequest('Yapay zekâ metin döndürmedi. Tekrar dene.');
      const hashtags = cleanTags(o.hashtags).slice(0, LINKEDIN_LIMITS.hashtags[1]);
      const title = polish(o.title || item.angle_title).slice(0, 120);
      const recFmt = LI_FORMATS[o.recommendedFormat] ? o.recommendedFormat : 'duz_metin';
      const fmtReason = polish(o.formatReason || LI_FORMATS[recFmt].desc).slice(0, 400);
      const strategy = Object.assign({
        day: 'Salı veya Perşembe', timeRange: '08:30 – 10:30', audience: b.audience || 'Sektör profesyonelleri',
        hookTip: 'İlk cümlede somut gözlemle başla.', closingTip: 'Sonda tek bir açık uçlu soru sor.'
      }, o.strategy && typeof o.strategy === 'object' ? o.strategy : {}, { perfNote });

      const ts = now();
      const chat = parseJson(item.chat_json, []);
      if (instruction) chat.push({ role: 'user', text: instruction, at: ts });
      chat.push({ role: 'assistant', text: polish(o.assistantNote || fmtReason) || 'Metin taslağı ve format önerisi hazır.', at: ts });

      db.prepare(`UPDATE linkedin_items SET status = 'duzenleme_bekliyor', voice = ?, person = ?, draft_title = ?, draft_text = ?, hashtags_json = ?,
        recommended_format = ?, format_reason = ?, strategy_json = ?, chat_json = ?, updated_at = ? WHERE id = ?`)
        .run(voice, who, title, body, JSON.stringify(hashtags), recFmt, fmtReason, JSON.stringify(strategy), JSON.stringify(chat), ts, item.id);

      return { item: toItem(getItem(b.id, item.id)) };
    },

    async reviseDraft(brandId, iid, { instruction = '', draftTitle, draftText, hashtags, modelRef = null } = {}) {
      const b = brands.get(brandId);
      const item = getItem(b.id, iid);
      const ts = now();
      const chat = parseJson(item.chat_json, []);

      if (!String(instruction || '').trim()) {
        const nt = draftTitle != null ? text(draftTitle, { field: 'Başlık', max: 160 }) : item.draft_title;
        const nb = draftText != null ? String(draftText).replace(/\r/g, '').trim().slice(0, LINKEDIN_LIMITS.max) : item.draft_text;
        const nh = hashtags != null ? cleanTags(hashtags).slice(0, LINKEDIN_LIMITS.hashtags[1]) : parseJson(item.hashtags_json, []);
        db.prepare('UPDATE linkedin_items SET draft_title = ?, draft_text = ?, hashtags_json = ?, updated_at = ? WHERE id = ?')
          .run(nt, nb, JSON.stringify(nh), ts, item.id);
        return { item: toItem(getItem(b.id, item.id)) };
      }

      const inst = String(instruction).trim().slice(0, 1000);
      const src = item.source_id ? getSource(b.id, item.source_id) : null;
      const prompt = [
        `Mevcut LinkedIn taslağını kullanıcının isteğine göre düzenle. Kullanıcının kendi cümlelerini ve kaynak verilerini koru; kaynakta olmayan bilgi/istatistik EKLEME.`,
        src ? `KAYNAK BİLGİLERİ:\n${src.raw_text.slice(0, 5000)}` : '',
        `MEVCUT METİN:\n${item.draft_text}`,
        `KULLANICININ İSTEĞİ: ${inst}`,
        'Sadece şu JSON biçiminde yanıt ver:',
        JSON.stringify({ text: 'Düzenlenmiş tam LinkedIn metni', hashtags: parseJson(item.hashtags_json, []), reply: 'Ne değiştirdiğini 1 cümlede açıkla' })
      ].filter(Boolean).join('\n\n');

      const r = await ai.run({ task: 'yazim', brandId: b.id, prompt, json: true, modelRef, temperature: 0.5 });
      const o = r.output || {};
      const body = String(o.text || '').replace(/\r/g, '').trim().slice(0, LINKEDIN_LIMITS.max) || item.draft_text;
      const nh = Array.isArray(o.hashtags) && o.hashtags.length ? cleanTags(o.hashtags).slice(0, LINKEDIN_LIMITS.hashtags[1]) : parseJson(item.hashtags_json, []);
      chat.push({ role: 'user', text: inst, at: ts }, { role: 'assistant', text: polish(o.reply || 'İsteğine göre güncellendi.'), at: ts });

      db.prepare('UPDATE linkedin_items SET draft_text = ?, hashtags_json = ?, chat_json = ?, updated_at = ? WHERE id = ?')
        .run(body, JSON.stringify(nh), JSON.stringify(chat), ts, item.id);
      return { item: toItem(getItem(b.id, item.id)) };
    },

    selectFormat(brandId, iid, { format } = {}) {
      const b = brands.get(brandId);
      const item = getItem(b.id, iid);
      const fmt = String(format || '').trim();
      if (!LI_FORMATS[fmt]) throw badRequest('Geçersiz paylaşım formatı.');
      const ts = now();
      const chat = parseJson(item.chat_json, []);
      chat.push({ role: 'assistant', text: `"${LI_FORMATS[fmt].label}" formatı seçildi. Paylaşım zamanını ve stratejiyi inceleyip onaylayabilirsin.`, at: ts });
      db.prepare("UPDATE linkedin_items SET selected_format = ?, status = 'paylasima_hazir', chat_json = ?, updated_at = ? WHERE id = ?")
        .run(fmt, JSON.stringify(chat), ts, item.id);
      return { item: toItem(getItem(b.id, item.id)) };
    },

    complete(brandId, iid, { scheduledAt = null, status = 'tamamlandi' } = {}) {
      const b = brands.get(brandId);
      const item = getItem(b.id, iid);
      if (!item.draft_text) throw badRequest('Tamamlamadan önce metni oluştur.');
      const st = LI_ITEM_STATUSES[status] ? status : 'tamamlandi';
      const ts = now();

      // Takvimde içerik kaydı yoksa oluştur veya güncelle
      let contentId = item.content_id;
      const tags = parseJson(item.hashtags_json, []);
      const title = item.draft_title || item.angle_title;
      const notes = `${LINKEDIN_VOICES[item.voice] || 'Şirket'}${item.selected_format ? ` · ${LI_FORMATS[item.selected_format]?.label || item.selected_format}` : ''}`;
      if (contentId) {
        workspace.updateContent(contentId, { title, caption: item.draft_text, hashtags: tags, notes, ...(scheduledAt ? { scheduledAt } : {}), done: st === 'tamamlandi' });
      } else {
        const c = workspace.createContent({ brandId: b.id, type: 'linkedin', title, caption: item.draft_text, hashtags: tags, notes, scheduledAt: scheduledAt || null });
        contentId = c.id;
        if (st === 'tamamlandi') workspace.updateContent(contentId, { done: true });
      }

      db.prepare('UPDATE linkedin_items SET status = ?, content_id = ?, updated_at = ? WHERE id = ?').run(st, contentId, ts, item.id);

      // Kaynaktaki tüm fikirler tamamlandıysa kaynağı da tamamlandı işaretle
      if (item.source_id) {
        const open = db.prepare("SELECT COUNT(*) AS n FROM linkedin_items WHERE source_id = ? AND status != 'tamamlandi'").get(item.source_id).n;
        if (open === 0) db.prepare("UPDATE linkedin_sources SET status = 'tamamlandi', updated_at = ? WHERE id = ?").run(ts, item.source_id);
      }

      return { item: toItem(getItem(b.id, item.id)), contentId };
    }
  };
}
