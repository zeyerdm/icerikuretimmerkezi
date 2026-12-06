// Açıklama üret: tasarımdaki yazılardan açıklama + hashtag; bölünen seri karelerine ayrı ayrı açıklama
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startServer, fakeProvider } from './helpers.js';

test('Açıklama üret: tek tasarım ve bölünmüş seri kareleri', async () => {
  let calls = 0;
  const provider = fakeProvider([prompt => {
    calls++;
    if (/"kareler"/.test(String(prompt))) {
      const ks = (/Açıklaması yazılacak kareler: ([\d, ]+)/.exec(String(prompt)) || [])[1].split(',').map(x => Number(x.trim()));
      return { kareler: ks.map(k => ({ k, caption: `Kare ${k} için açıklama.\n\n\n\nDevamı.`, hashtags: ['hukuk', '#yapay zeka', '#hukuk'] })) };
    }
    return { caption: 'Kanca satırı.\n\nAyrıntı paragrafı.', hashtags: '#bir #iki' };
  }]);
  const s = await startServer({ aiProvider: provider });
  try {
    const b = (await s.request('POST', '/api/brands', { name: 'Açıklama', sector: 'Hukuk' })).data.brand;
    const P = `/api/brands/${b.id}/posts`;
    const one = await s.request('POST', `${P}/caption`, { texts: [{ slide: 0, text: 'Doğru *bilgiye* ulaşın' }, { slide: 1, text: 'Hemen dene' }], topic: 'arama' });
    assert.equal(one.status, 200, JSON.stringify(one.data));
    assert.equal(one.data.caption, 'Kanca satırı.\n\nAyrıntı paragrafı.');
    assert.deepEqual(one.data.hashtags, ['#bir', '#iki']);
    assert.ok(!provider.calls[0].prompt.includes('*bilgiye*'), 'vurgu yıldızları modele gitmez');
    assert.equal((await s.request('POST', `${P}/caption`, { texts: [] })).status, 400);

    const board = (await s.request('POST', P, { blank: true, kind: 'seri', format: 'S1x3', title: 'Üçlü' })).data.post;
    assert.equal((await s.request('POST', `${P}/${board.id}/split-captions`, {})).status, 400, 'bölünmeden açıklama yazılmaz');
    const data = board.data;
    data.slides[0].layers = [0, 1, 2].map(i => ({ id: `t${i}`, type: 'text', text: `Kare yazısı ${i + 1}`, x: i * 1080 + 100, y: 200, w: 800, size: 60 }));
    await s.request('PUT', `${P}/${board.id}`, { data });
    const sp = (await s.request('POST', `${P}/${board.id}/split`)).data;
    assert.equal(sp.posts.length, 3);
    const before = calls;
    const c1 = await s.request('POST', `${P}/${board.id}/split-captions`, {});
    assert.equal(c1.status, 200, JSON.stringify(c1.data));
    assert.equal(calls, before + 1, 'bütün kareler tek istekle yazılır');
    assert.equal(c1.data.written, 3);
    assert.equal(c1.data.posts[1].data.caption, 'Kare 2 için açıklama.\n\nDevamı.');
    assert.deepEqual(c1.data.posts[1].data.hashtags, ['#hukuk', '#yapayzeka']);
    // Açıklaması olan kareye dokunulmaz; yeniden bölmede açıklama korunur
    const c2 = await s.request('POST', `${P}/${board.id}/split-captions`, {});
    assert.equal(c2.data.written, 0);
    assert.equal(calls, before + 1);
    const sp2 = (await s.request('POST', `${P}/${board.id}/split`)).data;
    assert.equal(sp2.posts[0].data.caption, 'Kare 1 için açıklama.\n\nDevamı.');
    const c3 = await s.request('POST', `${P}/${board.id}/split-captions`, { force: true });
    assert.equal(c3.data.written, 3);
  } finally { await s.stop(); }
});
