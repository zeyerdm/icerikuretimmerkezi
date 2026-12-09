import test from 'node:test';
import assert from 'node:assert/strict';
import { openDb } from '../server/db.js';
import { createBrandService } from '../server/services/brands.js';
import { createLinkedinIntelService, canonicalizeUrl, hashContent, parseSitemap } from '../server/services/linkedinIntel.js';

function setup() {
  const db = openDb(':memory:');
  const now = new Date().toISOString();
  db.prepare('INSERT INTO users (id, name, created_at) VALUES (?, ?, ?)').run('u1', 'Test User', now);
  const brands = createBrandService(db, 'u1');
  const b1 = brands.create({ name: 'Marka A', sector: 'Hukuk Teknolojisi' });
  const b2 = brands.create({ name: 'Marka B', sector: 'E-ticaret' });
  return { db, brands, b1, b2 };
}

test('canonicalizeUrl temizler ve hashContent tekrarları yakalar', () => {
  assert.equal(
    canonicalizeUrl('https://www.Ornek.com/blog/yazi-1/?utm_source=linkedin&fbclid=123&a=1#bolum'),
    'https://ornek.com/blog/yazi-1?a=1'
  );
  assert.equal(
    canonicalizeUrl('http://ornek.com/blog/yazi-1/'),
    'https://ornek.com/blog/yazi-1'
  );
  const h1 = hashContent('Yapay Zeka ve Hukuk', 'Kısa   özet metni.');
  const h2 = hashContent('yapay zeka ve hukuk', 'kısa özet metni.');
  assert.equal(h1, h2);
  assert.equal(h1.length, 64);
});

test('parseSitemap urlset ve sitemapindex ayrıştırır', () => {
  const xml = `<?xml version="1.0" encoding="UTF-8"?>
    <urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
      <url><loc>https://ornek.com/blog/yapay-zeka-raporu</loc><lastmod>2026-11-20</lastmod></url>
      <url><loc>https://ornek.com/category/genel</loc></url>
    </urlset>`;
  const r = parseSitemap(xml, 'https://ornek.com/sitemap.xml');
  assert.equal(r.urls.length, 1);
  assert.equal(r.urls[0].url, 'https://ornek.com/blog/yapay-zeka-raporu');
  assert.equal(r.urls[0].publishedAt, '2026-11-20');
});

test('LinkedIn Intel Faz 1: kaynak ekleme, tarama, tekrar engelleme ve marka izolasyonu', async () => {
  const { db, brands, b1, b2 } = setup();
  let shouldFail = false;
  const siteReader = {
    async readSource(url) {
      if (shouldFail) throw new Error('Bağlantı zaman aşımı');
      if (url.includes('sitemap')) {
        return {
          url,
          rawXml: `<urlset><url><loc>https://blog.ornek.com/yeni-yazi-2026?utm_medium=rss</loc><lastmod>2026-12-01</lastmod></url></urlset>`
        };
      }
      return {
        url,
        rawXml: `<rss><channel><item><title>Hukukta Yapay Zeka Donusumu</title><link>https://blog.ornek.com/hukuk-yz</link><description>Detayli ozet</description></item></channel></rss>`
      };
    },
    async readArticle(url) {
      return { url, title: 'Yeni Yazi 2026', text: 'Bu makale hukuk teknolojilerindeki yeni donusumu detayli sekilde anlatir.' };
    }
  };

  const intel = createLinkedinIntelService({ db, brands, siteReader });
  const rssSrc = intel.addSource(b1.id, { url: 'https://blog.ornek.com/feed', label: 'Örnek Blog', sourceType: 'rss', scanFrequency: 'daily' });
  const mapSrc = intel.addSource(b1.id, { url: 'https://blog.ornek.com/sitemap.xml', label: 'Örnek Sitemap', sourceType: 'sitemap' });

  // Aynı URL'nin farklı biçimiyle tekrar eklenmesi engellenir
  assert.throws(() => intel.addSource(b1.id, { url: 'https://www.blog.ornek.com/feed/?utm_source=test' }), /zaten eklenmiş/);

  const scan1 = await intel.scanSource(b1.id, rssSrc.id);
  assert.equal(scan1.newCount, 1);

  // İkinci taramada aynı makale tekrar eklenmemeli
  const scan2 = await intel.scanSource(b1.id, rssSrc.id);
  assert.equal(scan2.newCount, 0);

  // Sitemap taraması + hata -> yeniden deneme
  shouldFail = true;
  await assert.rejects(() => intel.scanSource(b1.id, mapSrc.id), /zaman aşımı/);
  const scansAfterErr = intel.listScans(b1.id, mapSrc.id);
  assert.equal(scansAfterErr[0].status, 'error');

  shouldFail = false;
  const scanMap = await intel.scanSource(b1.id, mapSrc.id);
  assert.equal(scanMap.newCount, 1);

  // Aynı içerik hash'iyle manuel ekleme engellenmeli
  await assert.rejects(() => intel.addManualArticle(b1.id, {
    title: 'Hukukta Yapay Zeka Donusumu',
    body: 'Bu makale hukuk teknolojilerindeki yeni donusumu detayli sekilde anlatir.'
  }), /zaten/);

  // Marka B'nin kaynak ve makaleleri izole olmalı
  assert.equal(intel.listSources(b2.id).length, 0);
  assert.equal(intel.listArticles(b2.id).length, 0);
  assert.equal(intel.listArticles(b1.id).length, 2);
});

test('LinkedIn Intel Faz 2: Gemini makale analizi, çoklu fırsatlar ve İlk 9 Paylaşım Planı', async () => {
  const { db, brands, b1 } = setup();
  const ai = {
    async run({ task }) {
      if (task === 'kesif_analiz') {
        return {
          model: 'gemini-flash-latest',
          provider: 'gemini',
          costUsd: 0.0012,
          output: {
            mainTopic: 'Hukukta yapay zekâ destekli karar aramanın hız ve doğruluk dengesi',
            topicCategory: 'LegalTech',
            summary: 'Makale, hukuk profesyonellerinin belge inceleme ve içtihat aramada yapay zekâdan nasıl yararlandığını ve veri güvenliği gereksinimlerini ele alıyor.',
            verifiableFacts: ['Kaynak gösteren araştırma doğrulamayı hızlandırır', 'İnsan denetimi zorunludur'],
            brandRelevanceScore: 92,
            brandRelevanceReason: 'Marka A doğrudan hukuk teknolojisi platformudur.',
            opportunities: [
              {
                title: 'Yapay zekâ hukuk dünyasını nasıl dönüştürüyor?',
                angleType: 'bilgilendirici',
                accountType: 'sirket',
                pillarName: 'Sektörel Dönüşüm',
                summary: 'Sektördeki dijitalleşme ve hız-doğruluk dengesi.',
                targetAudience: 'Avukatlar ve hukuk müşavirleri',
                rationale: 'Sektörel otorite kurmak için güçlü giriş.',
                recommendedFormat: 'duz_metin',
                priorityScore: 90
              },
              {
                title: 'Bu özelliği geliştirirken doğruluk sorununu nasıl çözdük?',
                angleType: 'kurucu_hikayesi',
                accountType: 'kisisel',
                pillarName: 'Güven ve Teknoloji',
                summary: 'Kurucunun geliştirme sürecindeki deneyimi.',
                targetAudience: 'LegalTech ekosistemi',
                rationale: 'Kişisel güven ve şeffaflık sağlar.',
                recommendedFormat: 'kisisel_hikaye',
                priorityScore: 84
              }
            ]
          }
        };
      }
      throw new Error('Beklenmeyen AI görevi');
    }
  };

  const intel = createLinkedinIntelService({ db, brands, siteReader: {}, ai });
  const art = await intel.addManualArticle(b1.id, {
    title: 'Hukukta Yapay Zeka ve Guven',
    body: 'Hukuk profesyonelleri her gun buyuk miktarda bilgiyle calisiyor. Kaynaklarin dogrulanabilirligi temel oneme sahip.'
  });

  const res = await intel.analyzeArticle(b1.id, art.id);
  assert.equal(res.analysis.brandRelevanceScore, 92);
  assert.equal(res.analysis.verifiableFacts.length, 2);
  assert.equal(res.opportunities.length, 2);
  assert.equal(res.opportunities[0].isRecommended, true);
  assert.equal(res.article.status, 'firsat_olusturuldu');

  // Aynı makale yeniden analiz edilirse aynı başlıklar çoğaltılmamalı
  const res2 = await intel.analyzeArticle(b1.id, art.id);
  assert.equal(res2.opportunities.length, 2);

  // İlk 9 Paylaşım Planı
  const plan1 = await intel.generateLaunchPlan(b1.id);
  assert.equal(plan1.created, 9);
  const plan2 = await intel.generateLaunchPlan(b1.id);
  assert.equal(plan2.created, 0);

  const opp = res.opportunities[0];
  const updated = intel.updateOpportunityStatus(b1.id, opp.id, 'secildi');
  assert.equal(updated.status, 'secildi');
});

test('LinkedIn Intel Faz 3: OpenAI post yazımı, revizyon, sadeleştirme ve kalite kontrolü', async () => {
  const { db, brands, b1 } = setup();
  const ai = {
    async run({ task }) {
      if (task === 'kesif_analiz') {
        return {
          model: 'gemini-flash-latest',
          provider: 'gemini',
          costUsd: 0.001,
          output: {
            mainTopic: 'Hukukta kaynak doğrulama',
            topicCategory: 'LegalTech',
            summary: 'Kaynak doğrulama zorunluluğu.',
            verifiableFacts: ['Kaynak gösteren araştırma doğrulamayı hızlandırır'],
            brandRelevanceScore: 95,
            brandRelevanceReason: 'Doğrudan ürün alanı',
            opportunities: [
              {
                title: 'Kaynak doğrulama neden kritik?',
                angleType: 'guven_teknoloji',
                accountType: 'sirket',
                pillarName: 'Güven ve Teknoloji',
                summary: 'Hukukta doğrulanabilirlik.',
                targetAudience: 'Avukatlar',
                rationale: 'Güven inşa eder',
                recommendedFormat: 'duz_metin',
                priorityScore: 95
              }
            ]
          }
        };
      }
      if (task === 'linkedin_yazim') {
        return {
          model: 'gpt-5',
          provider: 'openai',
          costUsd: 0.01,
          output: {
            title: 'Hukukta Güven',
            text: 'Hukukta hız tek başına yeterli değil.\n\n* Bilginin güvenilirliği\n* Kaynakların doğrulanabilirliği\n\nSizce en kritik ölçüt hangisi?',
            hashtags: ['#LegalTech', '#LEXONOMI'],
            alternatives: [{ label: 'Soru açısı', text: 'Kaynak göstermeyen bir yanıtı kullanır mısınız?' }]
          }
        };
      }
      if (task === 'linkedin_revizyon') {
        return {
          model: 'gpt-5-mini',
          provider: 'openai',
          costUsd: 0.002,
          output: {
            score: 94,
            issues: [],
            factualWarnings: [],
            improvedText: 'Hukukta hız tek başına yeterli değil.\n\nKaynakların doğrulanabilirliği her zaman ilk şarttır.',
            title: 'Hukukta Güven (Sade)',
            text: 'Hukukta hız tek başına yeterli değil.\n\nKaynakların doğrulanabilirliği her zaman ilk şarttır.',
            hashtags: ['#LegalTech']
          }
        };
      }
      throw new Error(`Beklenmeyen görev: ${task}`);
    }
  };

  const intel = createLinkedinIntelService({ db, brands, siteReader: {}, ai });
  const art = await intel.addManualArticle(b1.id, { title: 'Hukuk ve Guven', body: 'Kaynak gosteren arastirma dogrulamayi hizlandirir.' });
  const ana = await intel.analyzeArticle(b1.id, art.id);
  const opp = ana.opportunities[0];

  const drafted = await intel.draftFromOpportunity(b1.id, opp.id, { styleExamples: 'Kısa paragraflar' });
  assert.equal(drafted.draft.title, 'Hukukta Güven');
  assert.equal(drafted.draft.alternatives.length, 1);

  const simplified = await intel.reviseOpportunityDraft(b1.id, opp.id, { mode: 'simplify' });
  assert.ok(simplified.draft.text.includes('ilk şarttır'));

  const checked = await intel.reviseOpportunityDraft(b1.id, opp.id, { mode: 'quality_check' });
  assert.equal(checked.draft.qualityReport.score, 94);
  assert.equal(checked.draft.qualityReport.factualWarnings.length, 0);
});

test('LinkedIn Intel Faz 4 & 5: Fikir Havuzu, Stüdyo, Yayın Planı, Performans ve Onaylı Öğrenme', async () => {
  const { db, brands, b1 } = setup();
  const ai = {
    async run() {
      return {
        model: 'gemini-flash-latest',
        provider: 'gemini',
        costUsd: 0.001,
        output: {
          mainTopic: 'LegalTech Dönüşümü',
          topicCategory: 'LegalTech',
          summary: 'Özet bilgi.',
          verifiableFacts: ['Kaynak doğrulama önemlidir'],
          brandRelevanceScore: 90,
          brandRelevanceReason: 'Marka alanı',
          opportunities: [
            {
              title: 'Hukukta kaynak doğrulama',
              angleType: 'guven_teknoloji',
              accountType: 'sirket',
              pillarName: 'Güven ve Teknoloji',
              summary: 'Kısa özet',
              targetAudience: 'Avukatlar',
              rationale: 'Güven inşa eder',
              recommendedFormat: 'duz_metin',
              priorityScore: 88
            }
          ]
        }
      };
    }
  };

  const intel = createLinkedinIntelService({ db, brands, siteReader: {}, ai });
  const art = await intel.addManualArticle(b1.id, {
    title: 'Kaynak Dogrulama',
    url: 'https://ornek.com/kaynak-dogrulama',
    body: 'Kaynak dogrulama hukuk teknolojisinde temel guven unsurudur.'
  });
  const ana = await intel.analyzeArticle(b1.id, art.id);
  const opp = ana.opportunities[0];

  // Faz 4: Fikir Havuzuna aktarım + çift aktarım engeli
  const tr = intel.transferToIdeaPool(b1.id, opp.id);
  assert.ok(tr.ideaId);
  assert.equal(tr.opportunity.status, 'fikir_havuzuna_aktarildi');
  const ideaRow = db.prepare('SELECT * FROM ideas WHERE id = ?').get(tr.ideaId);
  assert.equal(ideaRow.source_article_id, art.id);
  assert.equal(ideaRow.source_opportunity_id, opp.id);
  assert.equal(ideaRow.source_url, 'https://ornek.com/kaynak-dogrulama');
  assert.throws(() => intel.transferToIdeaPool(b1.id, opp.id), /zaten Fikir Havuzuna aktarılmış/);

  // Prompt stüdyosu gönderimi
  const st = intel.sendToStudio(b1.id, opp.id, 'prompt');
  assert.ok(st.promptId);

  // Faz 5: Yayın Planı + aşama güncelleme + performans + onaylı öğrenme
  const planned = intel.addToPublishPlan(b1.id, opp.id, { scheduledAt: '2026-12-10T09:00', publishStage: 'yayina_hazir' });
  assert.ok(planned.contentId);
  assert.equal(planned.opportunity.publishStage, 'yayina_hazir');

  const staged = intel.updatePublishStage(b1.id, opp.id, { publishStage: 'yayinlandi', publishedUrl: 'https://linkedin.com/posts/123' });
  assert.equal(staged.opportunity.publishStage, 'yayinlandi');
  const contentRow = db.prepare('SELECT status, published_url FROM contents WHERE id = ?').get(planned.contentId);
  assert.equal(contentRow.status, 'yayinlandi');
  assert.equal(contentRow.published_url, 'https://linkedin.com/posts/123');

  const perfRes = intel.recordPerformance(b1.id, opp.id, { impressions: 1000, reach: 800, likes: 40, comments: 10, shares: 5, clicks: 25 });
  assert.equal(perfRes.opportunity.performance.engagementRate, 8);

  const planView = intel.listPublishPlan(b1.id);
  assert.equal(planView.items.length, 1);
  assert.equal(planView.summary.angleInsights[0].avgEngagementRate, 8);

  // Öğrenilen tercih önerisi (onaylı sabit hafızayı ezmez, status='oneri' olarak eklenir)
  const learned = intel.suggestMemoryLearning(b1.id);
  assert.equal(learned.layer, 'ogrenilen');
  assert.equal(learned.status, 'oneri');
  const factRow = db.prepare('SELECT * FROM brand_facts WHERE id = ?').get(learned.factId);
  assert.equal(factRow.layer, 'ogrenilen');
  assert.equal(factRow.status, 'oneri');
});
