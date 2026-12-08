// 7.8 Senaryolu (çok sahneli) prompt: üretim, bir sahne daha, uzat, değiştir, elle düzenleme, çeviri, sürüme dönme.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startServer, fakeProvider } from './helpers.js';

const sc = (n, extra = '') => ({ title: `Sahne ${n}`, prompt: `8 saniye; barista kafede ${extra}; 0-4 saniye süt dökülür, 4-8 saniye desen tamamlanır; yakın plan; kamera yavaşça yaklaşır; sıcak altın saat ışığı; kafe sesi ve caz müzik; gerçekçi sinematik; ekranda yazı yok; barista dikkatle çalışıyor, fincanın kenarında köpük parlıyor, arka planda bulanık kahve makinesi ve ahşap raflar, müşteri tezgâhın önünde bekliyor, sahne sakin ve davetkâr bir hava taşıyor` });

test('7.8 sahneli prompt: üret, devamını üret, uzat, değiştir, elle düzenle, çevir, sürüme dön', async () => {
  let step = 0;
  const provider = fakeProvider([p => {
    if (p.startsWith('PROMPT STUDIO · SAHNELİ')) return { title: 'Latte hikâyesi', scenes: [sc(1), sc(2), sc(3)] };
    if (p.startsWith('PROMPT STUDIO · SAHNE')) { step++; return { title: `Yeni ${step}`, prompt: sc(9, `yeni yazım ${step}`).prompt }; }
    if (p.startsWith('PROMPT ÇEVİRİSİ · SAHNELİ')) return { scenes: [1, 2, 3, 4].map(n => ({ title: `Scene ${n}`, prompt: `8 seconds; barista scene ${n}; no on-screen text` })) };
    return { title: 'x', prompt: 'x' };
  }]);
  const s = await startServer({ aiProvider: provider });
  try {
    const b = (await s.request('POST', '/api/brands', { name: 'Sahneli' })).data.brand;
    const url = `/api/brands/${b.id}/prompts`;
    const p = (await s.request('POST', url, { kind: 'video', brief: 'Barista latte art yapıyor', scenes: 3 })).data.prompt;
    assert.equal(p.scenes.length, 3);
    assert.match(provider.calls.at(-1).prompt, /birbirinin devamı olan 3 sahne/);
    assert.match(p.text, /^SAHNE 1 — Sahne 1\n8 saniye[\s\S]*SAHNE 3 — Sahne 3/);
    assert.equal(p.quality.scenes.length, 3);
    assert.equal(p.quality.ok, true, JSON.stringify(p.quality.missing));

    const added = (await s.request('POST', `${url}/${p.id}/scenes`, { action: 'add' })).data.prompt;
    assert.equal(added.scenes.length, 4);
    assert.match(provider.calls.at(-1).prompt, /MEVCUT SAHNELER:[\s\S]*SAHNE 3[\s\S]*Son sahnenin bittiği yerden devam eden YENİ bir sahne yaz \(sahne 4\)/);
    const ext = (await s.request('POST', `${url}/${p.id}/scenes`, { action: 'extend', index: 1 })).data.prompt;
    assert.match(ext.scenes[1].text, /yeni yazım 2/);
    assert.equal(ext.scenes[1].title, 'Yeni 2');
    assert.equal(ext.scenes[0].text, added.scenes[0].text, 'diğer sahneler değişmez');
    assert.equal((await s.request('POST', `${url}/${p.id}/scenes`, { action: 'rewrite', index: 0 })).status, 400, 'talimat zorunlu');
    const rw = (await s.request('POST', `${url}/${p.id}/scenes`, { action: 'rewrite', index: 0, instruction: 'gece olsun' })).data.prompt;
    assert.match(provider.calls.at(-1).prompt, /YALNIZCA sahne 1'i şu talimata göre yeniden yaz: gece olsun/);
    assert.match(rw.scenes[0].text, /yeni yazım 3/);
    assert.equal((await s.request('POST', `${url}/${p.id}/scenes`, { action: 'extend', index: 9 })).status, 400);
    assert.equal((await s.request('POST', `${url}/${p.id}/improve`, { action: 'kisalt' })).status, 400, 'genel geliştirme sahneli prompt\'ta sahne işlemlerine yönlendirir');

    // Elle düzenleme: metin sahnelerden yeniden kurulur
    const edited = (await s.request('PUT', `${url}/${p.id}`, { scenes: rw.scenes.map((x, i) => (i === 3 ? { title: 'Son', text: 'Elle yazılan son sahne' } : x)) })).data.prompt;
    assert.match(edited.text, /SAHNE 4 — Son\nElle yazılan son sahne$/);
    assert.equal((await s.request('PUT', `${url}/${p.id}`, { scenes: [] })).status, 400);

    // Çeviri: sahneler sırasıyla İngilizce olur, Türkçesi saklanır
    const tr = (await s.request('POST', `${url}/${p.id}/translate`, {})).data.prompt;
    assert.equal(tr.lang, 'en');
    assert.deepEqual(tr.scenes.map(x => x.title), ['Scene 1', 'Scene 2', 'Scene 3', 'Scene 4']);
    assert.match(tr.text, /^SCENE 1 — Scene 1/);
    assert.match(tr.textTr, /SAHNE 4 — Son/);

    // İlk sürüme dönünce 3 Türkçe sahne geri gelir
    const first = tr.versions.find(v => /İlk üretim/.test(v.note));
    const back = (await s.request('POST', `${url}/${p.id}/restore`, { versionId: first.id })).data.prompt;
    assert.equal(back.scenes.length, 3);
    assert.equal(back.lang, 'tr');
  } finally { await s.stop(); }
});

test('Araya sahne: verilen bilgiyle yalnız yeni sahne yazılır, diğerleri aynen kalır; tek metinli prompt serbest istekle düzenlenir', async () => {
  const provider = fakeProvider([p => {
    if (p.startsWith('PROMPT STUDIO · SAHNELİ')) return { title: 'Latte', scenes: [sc(1, 'bir'), sc(2, 'iki'), sc(3, 'üç')] };
    if (p.startsWith('PROMPT STUDIO · SAHNE')) return { title: 'Daktilo', prompt: sc(9, 'daktilo sahnesi').prompt };
    if (p.startsWith('PROMPT GELİŞTİRME')) return { title: 'x', prompt: 'Neon ışıklı gece sahnesi, barista latte yapıyor' };
    return { title: 'x', prompt: 'x' };
  }]);
  const s = await startServer({ aiProvider: provider });
  try {
    const b = (await s.request('POST', '/api/brands', { name: 'Araya' })).data.brand;
    const url = `/api/brands/${b.id}/prompts`;
    const p = (await s.request('POST', url, { kind: 'video', brief: 'Barista latte art yapıyor', scenes: 3 })).data.prompt;
    assert.equal((await s.request('POST', `${url}/${p.id}/scenes`, { action: 'insert', index: 1 })).status, 400, 'sahne bilgisi zorunlu');
    assert.equal((await s.request('POST', `${url}/${p.id}/scenes`, { action: 'insert', index: 7, instruction: 'x' })).status, 400, 'geçersiz konum');
    const r = (await s.request('POST', `${url}/${p.id}/scenes`, { action: 'insert', index: 1, instruction: 'eski daktiloya dokunur' })).data.prompt;
    assert.match(provider.calls.at(-1).prompt, /sahne 1 ile sahne 2 ARASINA girecek YENİ bir sahne yaz\. Bu sahnede olacaklar: eski daktiloya dokunur/);
    assert.equal(r.scenes.length, 4);
    assert.match(r.scenes[1].text, /daktilo sahnesi/);
    assert.deepEqual([r.scenes[0].text, r.scenes[2].text, r.scenes[3].text], [p.scenes[0].text, p.scenes[1].text, p.scenes[2].text], 'diğer sahneler kelimesi kelimesine aynı');
    assert.equal(r.versions[0].note, 'Sahne 2 araya eklendi');

    // Tek metinli prompt: seçim yokken serbest istek baştan yazdırmaz, gereken yeri değiştirir
    const one = (await s.request('POST', url, { manual: true, kind: 'gorsel', title: 'Tek', text: 'Barista latte yapıyor, gündüz' })).data.prompt;
    const t = (await s.request('POST', `${url}/${one.id}/improve`, { action: 'talimat', instruction: 'gece olsun' })).data.prompt;
    assert.match(provider.calls.at(-1).prompt, /İsteğin gerektirmediği bölümleri kelimesi kelimesine aynı bırak[\s\S]*gece olsun/);
    assert.match(t.text, /gece/);
    assert.equal((await s.request('POST', `${url}/${one.id}/improve`, { action: 'talimat' })).status, 400);
  } finally { await s.stop(); }
});

test('Reels açıklaması: planı olmayan Reels prompt\'unda da açıklama yazılır, elle düzenlenir ve takvime taşınır', async () => {
  const provider = fakeProvider([p => {
    if (p.startsWith('PROMPT STUDIO · SAHNELİ')) return { title: 'Latte', scenes: [sc(1, 'bir'), sc(2, 'iki')] };
    if (p.startsWith('REELS İNSTAGRAM AÇIKLAMASI')) return { caption: 'Sabah kahvesi neden önemli?\n\n' + 'Ayrıntı. '.repeat(150), hashtags: ['#kahve', '#reels', 'latte', '#barista', '#kahve', '#sabah'] };
    return { title: 'x', prompt: 'x' };
  }]);
  const s = await startServer({ aiProvider: provider });
  try {
    const b = (await s.request('POST', '/api/brands', { name: 'Kafe Nokta' })).data.brand;
    const url = `/api/brands/${b.id}/prompts`;
    const p = (await s.request('POST', url, { kind: 'reels', brief: 'Barista latte yapıyor', scenes: 2 })).data.prompt;
    assert.equal(p.plan, null);
    assert.equal(p.caption, '');
    assert.deepEqual(p.hashtags, []);
    const w = await s.request('POST', `${url}/${p.id}/caption`, {});
    assert.equal(w.status, 200, JSON.stringify(w.data));
    const ask = provider.calls.at(-1).prompt;
    assert.ok(ask.includes('barista kafede bir') && ask.includes('1200-1800'), 'senaryo ve uzunluk kuralı istemde');
    assert.ok(w.data.prompt.caption.startsWith('Sabah kahvesi'));
    assert.deepEqual(w.data.prompt.hashtags, ['#kahve', '#latte', '#barista', '#sabah', '#KafeNokta'], 'genel etiket atılır, tekrar silinir, marka etiketiyle 5e tamamlanır');
    // Elle düzenleme planı olmayan prompt'ta da kalır
    const e = (await s.request('PUT', `${url}/${p.id}`, { caption: 'Elle yazdım', hashtags: '#bir iki' })).data.prompt;
    assert.equal(e.caption, 'Elle yazdım');
    assert.deepEqual(e.hashtags, ['#bir', '#iki']);
    assert.equal((await s.request('GET', `${url}/${p.id}`)).data.prompt.caption, 'Elle yazdım');
    const c = (await s.request('POST', `${url}/${p.id}/schedule`, {})).data.content;
    assert.equal(c.caption, 'Elle yazdım');
    // Reels dışı türde açıklama yazılmaz
    const v = (await s.request('POST', url, { kind: 'video', brief: 'Latte', scenes: 2 })).data.prompt;
    assert.equal((await s.request('POST', `${url}/${v.id}/caption`, {})).status, 400);
  } finally { await s.stop(); }
});
