// Tasarımın dışa aktarma durumu: içerik penceresi ve düzenleyici aynı cümleyi gösterir.
const when = at => new Date(at).toLocaleString('tr-TR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
export function exportText(s) {
  if (!s || s.status === 'yok') return 'Bu tasarım henüz indirilmedi.';
  const last = `Son işlem: ${s.lastLabel}, ${when(s.lastAt)}.`;
  if (s.status === 'guncel') return `Son hâli dışa aktarıldı. ${last}`;
  if (s.status === 'eksik') return `Son hâlinin ${s.total} sayfasından ${s.exported} tanesi dışa aktarıldı. ${last}`;
  return `Tasarım son dışa aktarmadan sonra değişti; son hâli henüz indirilmedi. ${last}`;
}
