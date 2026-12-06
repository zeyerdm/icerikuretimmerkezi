import test from 'node:test';
import assert from 'node:assert/strict';
import { startServer, fakeProvider } from './helpers.js';

test('LinkedIn İçerik Stüdyosu: kaynak ekle → 3 açı çıkar → taslak yaz → revize et → format seç → tamamla', async () => {
  const ai = fakeProvider([
    p => {
      if (p.includes('LinkedIn paylaşım fikirleri çıkar')) {
        return {
          summary: 'Yapay zekâ destekli hukuk araştırmasının pratik faydaları.',
          keyFacts: ['11 milyon karar tarandı'],
          quotes: ['Doğru içtihada dakikalar içinde ulaşmak mümkün.'],
          angles: [
            { title: 'Hukuki araştırmada zaman tasarrufu', summary: 'Dönüşüm odaklı açı', type: 'Ana konu' },
            { title: 'İlk prototipi kurarken öğrendiklerim', summary: 'Deneyim odaklı açı', type: 'Kişisel deneyim' },
            { title: 'Hukuk teknolojisinde gelecek', summary: 'Sektörel bakış', type: 'Sektörel bakış' }
          ]
        };
      }
      if (p.includes('Mevcut LinkedIn taslağını kullanıcının isteğine göre düzenle')) {
        return {
          text: 'Dün bir avukatla konuşurken 11 milyon karar arasında nasıl arama yaptıklarını sordum.\n\nDoğru içtihada dakikalar içinde ulaşmak mümkün.\n\nSiz günde kaç saatinizi karar aramaya ayırıyorsunuz?',
          hashtags: ['#hukuk', '#legaltech', '#yapayzeka'],
          reply: 'Girişi daha kişisel hale getirdim.'
        };
      }
      return {
        title: 'Hukuki araştırmada zaman',
        text: '11 milyon karar arasında kaybolmak zorunda değilsiniz.\n\nDoğru içtihada dakikalar içinde ulaşmak mümkün.\n\nSiz nasıl araştırma yapıyorsunuz?',
        hashtags: ['#hukuk', '#legaltech', '#yapayzeka'],
        recommendedFormat: 'duz_metin',
        formatReason: 'Kişisel deneyim ve düşünce ağırlıklı olduğu için düz metin önerildi.',
        strategy: { day: 'Salı', timeRange: '09:00 – 10:30', audience: 'Avukatlar', hookTip: 'Soruyla başla', closingTip: 'Deneyim sor' },
        assistantNote: 'Taslak hazır.'
      };
    }
  ]);

  const s = await startServer({ aiProvider: ai });
  try {
    const b = (await s.request('POST', '/api/brands', { name: 'Lexonomi', sector: 'Hukuk' })).data.brand;
    const bid = b.id;

    // 1. Kaynak ekle (metin)
    const srcRes = await s.request('POST', `/api/brands/${bid}/linkedin/sources`, {
      type: 'text',
      title: 'İçtihat Yazısı',
      text: '11 milyon karar arasında doğru içtihada dakikalar içinde ulaşmak mümkün. Ekibimizle bunu sahada test ettik.'
    });
    assert.equal(srcRes.status, 201);
    const sid = srcRes.data.source.id;

    // 2. Analiz et → 3 açı
    const anRes = await s.request('POST', `/api/brands/${bid}/linkedin/sources/${sid}/analyze`, {});
    assert.equal(anRes.status, 200);
    assert.equal(anRes.data.items.length, 3);
    const itemId = anRes.data.items[0].id;

    // 2b. Öneriyi fikir havuzuna kaydet
    const poolRes = await s.request('POST', `/api/brands/${bid}/linkedin/items/${anRes.data.items[1].id}/to-pool`, {});
    assert.equal(poolRes.status, 201);
    assert.equal(poolRes.data.alreadySaved, false);
    const poolRes2 = await s.request('POST', `/api/brands/${bid}/linkedin/items/${anRes.data.items[1].id}/to-pool`, {});
    assert.equal(poolRes2.data.alreadySaved, true);

    // 3. Seçilen açı için taslak üret
    const drRes = await s.request('POST', `/api/brands/${bid}/linkedin/items/${itemId}/draft`, { voice: 'kisisel', person: 'Zeynep' });
    assert.equal(drRes.status, 200);
    assert.equal(drRes.data.item.status, 'duzenleme_bekliyor');
    assert.equal(drRes.data.item.recommendedFormat, 'duz_metin');
    assert.ok(drRes.data.item.strategy.day);

    // 4. Sohbetle revize et
    const rvRes = await s.request('PUT', `/api/brands/${bid}/linkedin/items/${itemId}`, { instruction: 'Girişi daha kişisel yap' });
    assert.equal(rvRes.status, 200);
    assert.ok(rvRes.data.item.draftText.includes('Dün bir avukatla'));

    // 5. Format seç & tamamla
    const fmRes = await s.request('POST', `/api/brands/${bid}/linkedin/items/${itemId}/format`, { format: 'carousel' });
    assert.equal(fmRes.status, 200);
    assert.equal(fmRes.data.item.status, 'paylasima_hazir');

    const cmpRes = await s.request('POST', `/api/brands/${bid}/linkedin/items/${itemId}/complete`, { status: 'tamamlandi' });
    assert.equal(cmpRes.status, 200);
    assert.equal(cmpRes.data.item.status, 'tamamlandi');
    assert.ok(cmpRes.data.contentId);
  } finally {
    await s.stop();
  }
});
