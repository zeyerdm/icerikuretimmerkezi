// Çevrimiçi deneme sürümünün hukuki metinleri: demo kullanım ve gizli tutma sözleşmesi,
// KVKK aydınlatma metni, gizlilik ve çerez politikası. Giriş yapmadan okunabilir (/hesap/sozlesme,
// /hesap/kvkk, /hesap/gizlilik); giriş ve kayıt formunda onaylanır, onay hesapta saklanır.
// Metin değişince TERMS_VERSION artırılır: herkes bir sonraki girişte yeni metni yeniden onaylar.
//
// Hizmeti sunan bir şirket değil, gerçek kişidir. Ad ve iletişim ortam değişkeniyle değiştirilebilir:
//   OPERATOR_NAME   ör. "Zeynep Erdem"
//   OPERATOR_EMAIL  ör. "iletisim@zanvas.com.tr"
// Not: Bu metinler genel bir taslaktır; yayına almadan önce bir hukukçuya okutulması önerilir.

export const TERMS_VERSION = '2026-12-11';
export const TERMS_DATE = '11 Aralık 2026';

export const operator = () => ({
  name: (process.env.OPERATOR_NAME || 'Zeynep Erdem').trim(),
  email: (process.env.OPERATOR_EMAIL || 'erdemzeynep1628@gmail.com').trim()
});

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

// Yapay zekâ sağlayıcıları: kullanıcı hangisinin anahtarını bağlarsa yalnız ona gönderilir
const PROVIDERS = 'Google (Gemini), OpenAI, Anthropic (Claude) ve OpenRouter';

export function agreementHtml() {
  const o = operator();
  const mail = `<a href="mailto:${esc(o.email)}">${esc(o.email)}</a>`;
  return `
<p class="zv-doc-meta">Sürüm: ${TERMS_DATE}</p>
<p class="zv-callout"><strong>Deneme sürümüdür, veriler silinebilir, garanti yoktur.</strong> Zanvas şu an kapalı bir deneme (demo) sürümüdür. Önemli işlerini yalnız burada tutma; düzenli olarak dışa aktar.</p>

<h2>1. Taraflar</h2>
<p>Bu sözleşme, Zanvas'ı geliştiren ve sunan gerçek kişi <b>${esc(o.name)}</b> (“Geliştirici”, iletişim: ${mail}) ile Zanvas'a giriş yapan kişi (“Kullanıcı”) arasındadır. Zanvas bir şirket tarafından değil, Geliştirici tarafından kişisel olarak sunulmaktadır.</p>

<h2>2. Zanvas nedir?</h2>
<p>Zanvas; sosyal medya yöneticileri ve küçük ekipler için bir içerik üretim merkezidir. Marka kimliği (logo, renk, ton), fikir ve takvim, post ve Reels tasarımı, haftalık toplantı kılavuzu, iş listeleri ve yapay zekâ destekli metin, görsel ve video üretimi tek yerde toplanır. Her hesabın verisi ayrı bir klasörde ve ayrı bir veritabanında tutulur; hesaplar birbirinin verisini göremez.</p>

<h2>3. Kendi yapay zekâ anahtarın</h2>
<p>Zanvas'ta herkesin ortak kullandığı bir yapay zekâ anahtarı <b>yoktur</b>. Yapay zekâ özelliklerini kullanmak için Kullanıcı kendi API anahtarını (ör. Google Gemini) bağlar. Bu anahtarla yapılan tüm istekler Kullanıcının kendi sağlayıcı hesabından ücretlendirilir; ücretlerden, kotalardan ve sağlayıcının kendi kullanım koşullarına uymaktan Kullanıcı sorumludur. Anahtar yalnız Kullanıcının hesabında, şifrelenmiş olarak saklanır ve tarayıcıya geri gönderilmez.</p>

<h2>4. Deneme sürümü: veriler ve garanti</h2>
<ul>
  <li>Hizmet “olduğu gibi” sunulur; kesintisiz, hatasız ya da belirli bir amaca uygun olacağı garanti edilmez.</li>
  <li>Deneme süresince özellikler değişebilir, kaldırılabilir; hesaplar ve veriler önceden haber verilerek ya da teknik bir sorun nedeniyle haber verilmeden silinebilir.</li>
  <li>Geliştirici günlük yedek almaya çalışır, ancak veri kaybına karşı güvence vermez. Kullanıcı önemli verilerini “Dışa aktar” ile kendi bilgisayarına almalıdır.</li>
  <li>Yapay zekânın ürettiği metin, görsel ve videolar hatalı, eksik ya da başkalarının haklarını ihlal eder nitelikte olabilir; yayınlamadan önce kontrol etmek Kullanıcının sorumluluğundadır.</li>
</ul>

<h2>5. Gizli tutma ve kopyalamama</h2>
<p>Zanvas henüz yayımlanmamış bir üründür. Kullanıcı, deneme sürümüne erişimi karşılığında şunları kabul eder:</p>
<ul>
  <li>Zanvas'ın arayüzünü, akışlarını, şablonlarını, özelliklerini ve çalışma biçimini <b>kopyalamamak</b>, taklit eden bir ürün geliştirmek ya da geliştirilmesine yardım etmek için kullanmamak.</li>
  <li>Yazılımı tersine mühendislikle çözmeye, kaynak kodunu elde etmeye, güvenlik önlemlerini aşmaya ya da sistemi otomatik araçlarla taramaya çalışmamak.</li>
  <li>Giriş kodunu ya da hesabını başkasıyla paylaşmamak.</li>
  <li>Deneme sürümünün ekran görüntülerini, videolarını veya ayrıntılı anlatımını Geliştiricinin yazılı izni olmadan herkese açık biçimde paylaşmamak. Kendi ürettiği içerikleri (postlar, metinler, görseller) dilediği gibi kullanabilir.</li>
</ul>
<p>Bu yükümlülük deneme süresi bittikten sonra da bir yıl boyunca devam eder. Zanvas'ın adı, logosu, tasarımı ve yazılımı üzerindeki tüm haklar Geliştiriciye aittir; bu sözleşme Kullanıcıya yalnız deneme amacıyla, devredilemez ve geri alınabilir bir kullanım izni verir.</p>

<h2>6. Kullanıcının içerikleri</h2>
<p>Kullanıcının yüklediği marka bilgileri, dosyalar ve ürettiği içerikler Kullanıcıya aittir. Geliştirici bu içerikleri yalnız hizmeti çalıştırmak, yedeklemek ve hataları gidermek için işler; satmaz, reklam için kullanmaz, başka kullanıcılara göstermez. Kullanıcı yüklediği içerikler için gerekli haklara sahip olduğunu ve hukuka aykırı içerik yüklemeyeceğini kabul eder.</p>

<h2>7. Sorumluluğun sınırı</h2>
<p>Hizmet ücretsiz bir deneme olarak sunulduğundan, kanunun izin verdiği ölçüde Geliştirici; veri kaybı, kazanç kaybı, yapay zekâ sağlayıcılarının ücretleri ya da üretilen içeriklerin kullanımından doğan dolaylı zararlardan sorumlu değildir. Kasıt ve ağır ihmal hâlleri saklıdır.</p>

<h2>8. Sona erme</h2>
<p>Kullanıcı istediği zaman hizmeti bırakabilir ve ${mail} adresine yazarak hesabının ve verilerinin silinmesini isteyebilir. Geliştirici, bu sözleşmeye aykırı kullanımda erişimi durdurabilir; deneme sürümünü dilediği zaman sonlandırabilir.</p>

<h2>9. Değişiklikler ve uygulanacak hukuk</h2>
<p>Metin güncellenirse Kullanıcıdan bir sonraki girişte yeniden onay istenir. Bu sözleşmeye Türkiye Cumhuriyeti hukuku uygulanır.</p>

<p>Kişisel verilerin nasıl işlendiği <a href="/hesap/kvkk">KVKK Aydınlatma Metni</a>'nde, çerezler <a href="/hesap/gizlilik">Gizlilik ve Çerez Politikası</a>'nda anlatılır.</p>`;
}

export function kvkkHtml() {
  const o = operator();
  const mail = `<a href="mailto:${esc(o.email)}">${esc(o.email)}</a>`;
  return `
<p class="zv-doc-meta">Sürüm: ${TERMS_DATE}</p>
<p>6698 sayılı Kişisel Verilerin Korunması Kanunu (“KVKK”) uyarınca, Zanvas deneme sürümünü kullanırken kişisel verilerinin nasıl işlendiğini aşağıda açıklıyoruz.</p>

<h2>1. Veri sorumlusu</h2>
<p>Veri sorumlusu, Zanvas'ı gerçek kişi olarak geliştiren ve sunan <b>${esc(o.name)}</b>'dir. İletişim: ${mail}.</p>

<h2>2. İşlenen kişisel veriler</h2>
<ul>
  <li><b>Kimlik ve iletişim:</b> e-posta adresi (kodla girişte yalnız giriş kodunun etiketi).</li>
  <li><b>Hesap güvenliği:</b> şifrenin geri çevrilemez özeti (şifrenin kendisi saklanmaz), oturum kayıtları, sözleşme onay tarihi.</li>
  <li><b>İşlem güvenliği:</b> IP adresi (yalnız hatalı giriş denemelerini sınırlamak için, bellekte ve kısa süreli), hata kayıtları (hangi işlemde hata olduğu; içerik metni değil).</li>
  <li><b>Kullanıcının girdiği içerik:</b> marka bilgileri, notlar, toplantı ve iş listeleri, yüklenen logo, görsel ve videolar. Bu içerikler başka kişilere ait kişisel veriler içeriyorsa, bunları yükleme konusunda gerekli izni almak Kullanıcının sorumluluğundadır.</li>
  <li><b>Yapay zekâ anahtarı:</b> Kullanıcının bağladığı API anahtarı, hesabında şifreli olarak.</li>
</ul>

<h2>3. İşleme amaçları ve hukuki sebepler</h2>
<ul>
  <li>Hesabın açılması, girişin sağlanması ve hizmetin sunulması: sözleşmenin kurulması ve ifası (KVKK m. 5/2-c).</li>
  <li>Güvenlik, kötüye kullanımın önlenmesi, hata takibi ve yedekleme: veri sorumlusunun meşru menfaati (m. 5/2-f).</li>
  <li>Şifre sıfırlama gibi zorunlu hesap e-postaları: sözleşmenin ifası (m. 5/2-c).</li>
  <li>Hukuki yükümlülüklerin yerine getirilmesi: m. 5/2-ç.</li>
</ul>

<h2>4. Aktarım ve yurt dışına aktarım</h2>
<p>Kişisel veriler satılmaz ve reklam amacıyla paylaşılmaz. Hizmetin çalışması için aşağıdaki hizmet sağlayıcılara aktarılabilir. Bu sağlayıcıların sunucuları <b>yurt dışında</b> (ağırlıklı olarak ABD ve Avrupa Birliği) bulunabilir:</p>
<ul>
  <li><b>Yapay zekâ sağlayıcıları (${PROVIDERS}):</b> Kullanıcı bir yapay zekâ özelliğini kullandığında, isteğin içeriği (ör. marka bilgisi, konu, yüklenen görsel) Kullanıcının kendi bağladığı anahtarla ilgili sağlayıcıya gönderilir. Bu gönderim Kullanıcının kendi sağlayıcı hesabı üzerinden yapılır ve o sağlayıcının gizlilik koşullarına tabidir.</li>
  <li><b>Barındırma ve ağ altyapısı (sunucu sağlayıcısı, Cloudflare):</b> sitenin erişilebilir ve güvenli olması için trafik bu altyapıdan geçer.</li>
  <li><b>E-posta gönderimi (Resend):</b> yalnız şifre sıfırlama gibi hesap e-postaları için e-posta adresi.</li>
</ul>
<p>Yurt dışına aktarım, KVKK m. 9 kapsamında Kullanıcının giriş sırasında ayrıca verdiği <b>açık rızaya</b> ve ilgili sağlayıcıların standart sözleşme ve güvencelerine dayanır. Kullanıcı bu rızayı istediği zaman geri alabilir; bu durumda yapay zekâ özellikleri kullanılamaz ve hesap Kullanıcının isteğiyle kapatılır.</p>

<h2>5. Saklama süresi</h2>
<p>Veriler hesap açık olduğu sürece saklanır. Hesap silindiğinde veriler ve yedekleri en geç 30 gün içinde silinir. Deneme sürümü sona ererse Kullanıcıya verilerini dışa aktarması için makul süre tanınmaya çalışılır. Hata kayıtları en fazla 90 gün tutulur.</p>

<h2>6. Güvenlik</h2>
<p>Bağlantılar şifrelidir (HTTPS). Şifreler scrypt ile özetlenir; oturum ve sıfırlama anahtarlarının yalnız özetleri saklanır. Her hesabın verisi ayrı bir klasör ve veritabanındadır.</p>

<h2>7. Hakların (KVKK m. 11)</h2>
<p>Kişisel verilerinin işlenip işlenmediğini öğrenme, bilgi isteme, amacına uygun kullanılıp kullanılmadığını öğrenme, aktarıldığı kişileri bilme, eksik veya yanlış işlenmişse düzeltilmesini, silinmesini ya da yok edilmesini isteme, bu işlemlerin aktarılan kişilere bildirilmesini isteme, otomatik sistemlerle analiz sonucu aleyhine bir sonuç çıkmasına itiraz etme ve zarara uğradıysan giderilmesini talep etme hakların vardır.</p>
<p>Başvurularını ${mail} adresine yazabilirsin. Başvurular en geç 30 gün içinde ücretsiz yanıtlanır.</p>`;
}

export function privacyHtml() {
  const o = operator();
  const mail = `<a href="mailto:${esc(o.email)}">${esc(o.email)}</a>`;
  return `
<p class="zv-doc-meta">Sürüm: ${TERMS_DATE}</p>
<h2>Kısaca</h2>
<ul>
  <li>Reklam yok, takip yok, verilerin satılmaz.</li>
  <li>Analiz (istatistik) aracı, reklam çerezi ya da üçüncü taraf takip kodu kullanılmaz.</li>
  <li>Her hesabın verisi ayrı tutulur; hesaplar birbirini göremez.</li>
  <li>Yapay zekâ isteğin, yalnız senin bağladığın anahtarla, senin seçtiğin sağlayıcıya gider.</li>
</ul>

<h2>Çerezler</h2>
<p>Yalnız bir adet <b>zorunlu oturum çerezi</b> kullanılır: <code>zv_oturum</code>. Giriş yaptığını hatırlamak için gereklidir, en fazla 30 gün geçerlidir, yalnız bu site tarafından okunabilir ve çıkış yaptığında silinir. Zorunlu olduğu için ayrıca izin istenmez. Uygulama, tema ve son açılan sekme gibi küçük tercihleri tarayıcının kendi deposunda (localStorage) tutabilir; bunlar sunucuya gönderilmez.</p>

<h2>Hangi veriler, neden?</h2>
<p>Ayrıntılı liste, amaçlar, aktarılan hizmet sağlayıcılar ve yurt dışına aktarım <a href="/hesap/kvkk">KVKK Aydınlatma Metni</a>'nde yer alır.</p>

<h2>Hata kayıtları</h2>
<p>Deneme sürümünde bir şey bozulursa sorunu bulup düzeltebilmek için hata kaydı tutulur: hata mesajı, hangi adreste olduğu, zaman ve hesabın kısa kimliği. Ürettiğin içeriklerin metni ya da yüklediğin dosyalar hata kaydına yazılmaz. Kayıtlar en fazla 90 gün saklanır.</p>

<h2>Verilerini silmek</h2>
<p>Uygulamadaki markaları ve içerikleri dilediğin zaman silebilirsin. Hesabının tamamen silinmesi için ${mail} adresine yaz.</p>

<p>Kullanım koşulları ve gizli tutma yükümlülüğü için <a href="/hesap/sozlesme">Demo Kullanım ve Gizlilik Sözleşmesi</a>'ne bak.</p>`;
}
