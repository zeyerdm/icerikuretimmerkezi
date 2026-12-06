// Kurulumda var olan hesap adresleri ve önceki paylaşımlardan öğrenme:
// - seçilen kanalların hesap adresi sorulur, Kanallar ve içerikler'de saklanır ve sonradan değiştirilir
// - yapıştırılan paylaşım metinlerinden yazım dili (onay bekleyen bilgi kartı), iletişim dili ve benzer fikirler çıkar
// - okunamayan bağlantı (giriş isteyen Instagram / LinkedIn gönderisi) açıkça not edilir, uydurulmaz
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startServer, fakeProvider } from './helpers.js';

async function waitAi(s, brandId, ms = 5000) {
  const t0 = Date.now();
  for (;;) {
    const st = (await s.request('GET', `/api/brands/${brandId}/onboard`)).data.state;
    if (st.ai && st.ai.status !== 'calisiyor') return st.ai;
    if (Date.now() - t0 > ms) throw new Error('yapay zekâ işi bitmedi');
    await new Promise(r => setTimeout(r, 50));
  }
}

test('kurulum: hesap adresleri yalnız seçilen kanallar için sorulur, saklanır ve değiştirilir', async () => {
  const s = await startServer({ aiProvider: fakeProvider([{ reply: 'x' }]) });
  try {
    const b = (await s.request('POST', '/api/brands', { name: 'Hesaplı' })).data.brand;
    const url = `/api/brands/${b.id}/onboard`;
    let st = (await s.request('POST', `${url}/absorb`, {})).data;
    assert.ok(!st.questions.some(q => q.key === 'accounts'), 'kanal seçilmeden hesap sorulmaz');
    st = (await s.request('PUT', `${url}/answer/channels`, { value: ['instagram', 'linkedin', 'blog'] })).data;
    const q = st.questions.find(x => x.key === 'accounts');
    assert.deepEqual(q.fields.map(f => f.key), ['instagram', 'linkedin'], 'blog için ayrıca sorulmaz');
    st = (await s.request('PUT', `${url}/answer/accounts`, { value: { instagram: '@hesapli', linkedin: 'linkedin.com/company/hesapli', tiktok: 'x', yok: 'y' } })).data;
    assert.ok(!st.questions.some(x => x.key === 'accounts'), 'bir daha sorulmaz');
    let setup = (await s.request('GET', `/api/brands/${b.id}/setup`)).data.setup;
    assert.deepEqual(setup.accounts, { instagram: '@hesapli', linkedin: 'linkedin.com/company/hesapli', tiktok: 'x' }, 'bilinmeyen kanal atılır');
    // Sonradan Kanallar ve içerikler'den değiştirilir; başka cevap kaydedilirken silinmez
    await s.request('PUT', `/api/brands/${b.id}/setup/yapi`, { channels: ['instagram'], contentKinds: ['post'], hasMascot: false, hasPlace: false, accounts: { instagram: '@yeni' } });
    setup = (await s.request('GET', `/api/brands/${b.id}/setup`)).data.setup;
    assert.deepEqual(setup.accounts, { instagram: '@yeni' });
    await s.request('PUT', `${url}/answer/hasPlace`, { value: true });
    assert.deepEqual((await s.request('GET', `/api/brands/${b.id}/setup`)).data.setup.accounts, { instagram: '@yeni' }, 'başka cevap hesapları silmez');
  } finally { await s.stop(); }
});

test('kurulum: önceki paylaşımlardan dil, fikir ve okunamayan bağlantı notu', async () => {
  const provider = fakeProvider([p => {
    if (p.startsWith('ÖNCEKİ PAYLAŞIMLARDAN')) return { tone: 'Samimi, sen diye hitap eder; kısa cümleler.', structure: 'Soruyla açılır, üç maddeyle ilerler, yorum çağrısıyla biter.', phrases: ['Hadi başlayalım'], hashtags: ['#zeytin'], themes: ['hasat'], ideas: [{ title: 'Zeytin hasadında ilk gün', description: 'Sahadan', format: 'reels', category: 'egitici' }, { title: 'Soğuk sıkım nedir', description: '', format: 'carousel', category: 'egitici' }] };
    return { ideas: [] };
  }]);
  // Instagram bağlantısı giriş sayfası döndürür: okunamaz sayılmalı
  const siteFetch = async () => new Response('<html><head><title>Instagram</title></head><body><main>Log in to see photos</main></body></html>', { status: 200, headers: { 'content-type': 'text/html; charset=utf-8' } });
  const s = await startServer({ aiProvider: provider, siteFetch, siteAllowPrivate: true });
  try {
    const b = (await s.request('POST', '/api/brands', { name: 'Zeytinci' })).data.brand;
    const url = `/api/brands/${b.id}/onboard`;
    let st = (await s.request('POST', `${url}/absorb`, {})).data;
    assert.ok(st.questions.some(q => q.key === 'samples'), 'örnek paylaşım sorulur');
    const sample = 'Hasat başladı! Bu yıl zeytinler erken olgunlaştı, sen de gel gör. Hadi başlayalım #zeytin\n\nhttps://www.instagram.com/p/ABC123/';
    st = (await s.request('PUT', `${url}/answer/samples`, { value: sample })).data;
    assert.ok(!st.questions.some(q => q.key === 'samples'));
    await s.request('POST', `${url}/finish`, {});
    const ai = await waitAi(s, b.id);
    assert.equal(ai.status, 'bitti', JSON.stringify(ai));
    assert.ok(ai.notes.some(n => /1 bağlantı okunamadı/.test(n)), ai.notes.join(' | '));
    assert.ok(ai.found.some(f => /yazım dilin çıkarıldı/.test(f)), ai.found.join(' | '));
    const call = provider.calls.find(c => c.prompt.startsWith('ÖNCEKİ PAYLAŞIMLARDAN'));
    assert.match(call.prompt, /Hasat başladı!/);
    assert.ok(!/Log in to see/.test(call.prompt), 'giriş sayfası metni yapay zekâya gitmez');
    assert.ok(!/instagram\.com/.test(call.prompt), 'okunamayan bağlantı metne karışmaz');
    assert.match((await s.request('GET', `/api/brands/${b.id}`)).data.brand.tone, /Samimi/);
    const titles = (await s.request('GET', `/api/brands/${b.id}/ideas`)).data.ideas.map(i => i.title);
    assert.ok(titles.includes('Zeytin hasadında ilk gün') && titles.includes('Soğuk sıkım nedir'), titles.join(' | '));
    const mem = (await s.request('GET', `/api/brands/${b.id}/memory`)).data.memory;
    assert.ok(!mem.facts.some(f => f.title.startsWith('Paylaşım dili') && f.status === 'onayli'), 'onaysız üretime girmez');
    // İkinci çalıştırmada aynı örnekler yeniden okunmaz
    const n = provider.calls.filter(c => c.prompt.startsWith('ÖNCEKİ PAYLAŞIMLARDAN')).length;
    await s.request('POST', `${url}/enrich`, {});
    await waitAi(s, b.id);
    assert.equal(provider.calls.filter(c => c.prompt.startsWith('ÖNCEKİ PAYLAŞIMLARDAN')).length, n);
  } finally { await s.stop(); }
});
