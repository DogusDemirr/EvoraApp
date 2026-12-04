import { currentLocale } from '../i18n/runtime';
export const financeTr = {
  distribution: 'Brüt gider dağılımı', noDistribution: 'Gösterilecek pozitif brüt gider yok.',
  distributionNote: 'Dilimler brüt gider paylarını gösterir. İadeler net tutarlarda ayrıca düşülür.',
  spaceNotReady: 'Finans alanı hazır değil',
  shoppingNote: 'Alışveriş listesine ürün eklemek finans gideri oluşturmaz. Raporlar, yapılandırılmış finans alanına kaydedilen gelir ve giderlerden hazırlanır.',
  title: 'Finans raporları', subtitle: 'Kayıtlı hareketlerinize açık bir bakış.', personal: 'Kişisel', shared: 'Ortak', scope: 'Finans alanı',
  range: 'Tarih aralığı', from: 'Başlangıç · YYYY-MM-DD', to: 'Bitiş (hariç) · YYYY-MM-DD', apply: 'Raporu göster', month: 'Bu ay', year: 'Son 12 ay',
  invalidRange: 'Geçerli ve en fazla 36 aylık bir tarih aralığı seçin.', currency: 'Alan para birimi', currencyNote: 'Kur dönüşümü yapılmaz. Her rapor yalnız seçili alanın para birimindedir.',
  refresh: 'Yenile', loading: 'Finans raporu yükleniyor', network: 'Rapor alınamadı. Bağlantınızı kontrol edip yeniden deneyin.',
  unavailable: 'Finans alanı bulunamadı veya erişiminiz yok.', invalidResponse: 'Rapor güvenli biçimde doğrulanamadı. Yeniden deneyin.',
  limited: 'Rapor aralığını daraltıp yeniden deneyin.', denied: 'Bu finans alanına erişilemiyor.', scopeMissing: 'Bu hanedeki üyeliğiniz doğrulanamadı. Başka bir alan seçin.',
  summary: 'Dönem özeti', gross: 'Brüt gider', refunds: 'İade', net: 'Net gider', income: 'Gelir', difference: 'Kayıtlı dönem farkı',
  differenceNote: 'Gelir eksi net gider; banka bakiyesi değildir. Taslaklar ve ödenmemiş planlar dahil edilmez.',
  categories: 'Kategori dağılımı', trend: 'Aylık görünüm', budgets: 'Bütçe karşılaştırması', upcoming: 'Bekleyen ödemeler',
  noRecords: 'Bu dönemde gerçekleşmiş hareket yok.', noCategories: 'Bu dönemde gider veya iade kaydı yok.', noBudgets: 'Bu aralıkta aktif bütçe yok.', noPayments: 'Bu aralıkta bekleyen ödeme yok.',
  limit: 'Bütçe', spent: 'Net harcama', remaining: 'Kalan', over: 'Aşım', percentage: 'Kullanım', undefined: 'Tanımsız', partial: 'Kısmi dönem · bütçe orantılanmadı; yüzde hesaplanmaz.',
  general: 'Genel bütçe', planned: 'Planlanan; gerçekleşmiş gider değildir.', pendingTotal: 'Bekleyen toplam', previous: 'Önceki sayfa', next: 'Sonraki sayfa',
  asOf: 'Rapor zamanı', emptyAction: 'Yeniden dene', table: 'Exact tutarlar', readOnly: 'Salt okunur rapor',
  spaceMissing: 'Seçili finans alanı henüz yapılandırılmamış veya erişiminiz yok. Rapor için erişebildiğiniz, yapılandırılmış bir alan seçin. Bu ekran finans alanını otomatik oluşturmaz.',
};
const financeEn: Record<keyof typeof financeTr, string> = {
  distribution: 'Gross expense breakdown', noDistribution: 'No positive gross expenses to display.',
  distributionNote: 'Slices show shares of gross expenses. Refunds are deducted separately in net amounts.',
  spaceNotReady: 'Finance space is not ready',
  shoppingNote: 'Adding a shopping item does not create a financial expense. Reports use income and expenses recorded in a configured finance space.',
  spaceMissing: 'The selected finance space has not been configured or is unavailable to you. Choose an accessible, configured space to view reports. This screen does not create finance spaces automatically.',
  title: 'Finance reports', subtitle: 'A clear view of your recorded activity.', personal: 'Personal', shared: 'Shared', scope: 'Finance space',
  range: 'Date range', from: 'From · YYYY-MM-DD', to: 'To (exclusive) · YYYY-MM-DD', apply: 'Show report', month: 'This month', year: 'Last 12 months',
  invalidRange: 'Choose a valid date range of at most 36 months.', currency: 'Space currency', currencyNote: 'No currency conversion. Each report uses only the selected space currency.',
  refresh: 'Refresh', loading: 'Loading finance report', network: 'Unable to load the report. Check your connection and try again.', unavailable: 'Finance space not found or access unavailable.', invalidResponse: 'The report could not be verified safely. Try again.',
  limited: 'Choose a smaller report range and try again.', denied: 'This finance space is unavailable.', scopeMissing: 'Your membership could not be verified. Choose another space.',
  summary: 'Period summary', gross: 'Gross expenses', refunds: 'Refunds', net: 'Net expenses', income: 'Income', difference: 'Recorded period difference', differenceNote: 'Income minus net expenses; not a bank balance. Drafts and unpaid plans are excluded.',
  categories: 'Category breakdown', trend: 'Monthly view', budgets: 'Budget comparison', upcoming: 'Pending payments', noRecords: 'No actual transactions in this period.', noCategories: 'No expense or refund records in this period.', noBudgets: 'No active budgets in this range.', noPayments: 'No pending payments in this range.',
  limit: 'Budget', spent: 'Net spending', remaining: 'Remaining', over: 'Over budget', percentage: 'Usage', undefined: 'Undefined', partial: 'Partial period · budget is not prorated; no percentage is calculated.',
  general: 'Overall budget', planned: 'Planned; not an actual expense.', pendingTotal: 'Pending total', previous: 'Previous page', next: 'Next page', asOf: 'Generated at', emptyAction: 'Try again', table: 'Exact amounts', readOnly: 'Read-only report',
};
const names = { tr: { BILLS: 'Faturalar', GROCERIES: 'Market', RENT: 'Kira', DUES: 'Aidat', INTERNET: 'İnternet', TRANSPORT: 'Ulaşım', FUEL: 'Yakıt', OTHER: 'Diğer' }, en: { BILLS: 'Bills', GROCERIES: 'Groceries', RENT: 'Rent', DUES: 'Dues', INTERNET: 'Internet', TRANSPORT: 'Transport', FUEL: 'Fuel', OTHER: 'Other' } };
export const financeCopy = () => currentLocale() === 'en' ? financeEn : financeTr;
export const categoryName = (code: string, name: string | null) => name ?? (names[currentLocale()] as Record<string, string>)[code] ?? code;
