import type { CatalogShape } from './types';
export const uxTr = {
  account: 'Hesap', application: 'Uygulama', help: 'Yardım', legal: 'Yasal', session: 'Oturum', english: 'English', languageNote: 'Dil tercihi bu cihazdaki hesaplar için ortaktır; hesap veya hane verisi içermez.', languageSaveError: 'Dil bu oturumda değişti ancak cihazda saklandığı doğrulanamadı. Daha sonra yeniden seçin.',
  guide: 'Uygulama Nasıl Kullanılır?', next: 'İleri', previous: 'Geri', close: 'Kapat', step: (n: number, total: number) => `Adım ${n} / ${total}`,
  welcome: 'EVORA’ya hoş geldin', welcomeBody: 'Ev işlerini ve alışverişi tek başına veya sevdiklerinle birlikte yönet.',
  guideSteps: [
    { title: 'EVORA’ya hoş geldin', body: 'Bugün ekranından aktif hanenin görev ve alışveriş özetini gör. Kullanıcı verileri sunucudan gelir.' },
    { title: 'Haneni kur', body: 'Bir hane oluştur veya güvenli davet bağlantısıyla katıl. Tek başına başlamak için davet gerekmez.' },
    { title: 'Üyelerini davet et', body: 'Hane sahibi Hane ve Üyeler ekranından davet oluşturup paylaşabilir. Daveti yalnız güvendiğin kişilere gönder.' },
    { title: 'Ortak liste oluştur', body: 'Alışveriş sekmesinden Yeni Liste’yi seç. Aktif hanenin üyeleri aynı listeyi kullanır.' },
    { title: 'Ürün ekle ve tamamla', body: 'Ürün adı, miktar ve gerekirse birim gir. Ürünü aldığında tamamlandı olarak işaretle. Çakışmada güncel kaydı yükle.' },
    { title: 'Görevi paylaş', body: 'Görevler sekmesinden görev oluştur ve aktif bir üyeye ata veya atanmamış bırak.' },
    { title: 'Tarih ve tekrar belirle', body: 'Takvim ve saatten son tarihi seç; istersen günlük, haftalık veya aylık tekrar belirle. Tekrar UTC takvimine bağlıdır; yerel saat değişebilir.' },
    { title: 'Geçmişi takip et', body: 'Görevi açarak kim tarafından ne zaman tamamlandığını gör. Tek seferlik görevin tamamlanması geri alınabilir; tekrarlayan görevde sonraki tarih sunucudan gelir.' },
  ],
  kvkk: 'KVKK Aydınlatma Metni', privacy: 'Gizlilik Politikası', draft: 'Taslak · Hukuki inceleme bekleniyor', legalBefore: 'Kişisel bilgilerinizi girmeden önce aydınlatma metnini ve gizlilik politikasını okuyabilirsiniz. Bu bağlantılar bir açık rıza onayı değildir.',
  comingSoon: 'Yakında', notificationsSoon: 'Bildirimler henüz kullanıma açılmadı. İzin istenmez ve bildirim gönderilmez.',
  date: 'Son tarih', time: 'Saat', chooseDate: 'Tarih seç', chooseTime: 'Saat seç', select: 'Seç', clear: 'Temizle', notSelected: 'Seçilmedi', pickerUnavailable: 'Bu platformda native seçici açılamadı. Bu işlem Android/iOS uygulamasında kullanılabilir.', nativeLocale: 'Sistem takvimindeki ay ve gün adları cihazın uygulama dilini izler.',
  taskCount: (n: number) => `${n.toLocaleString('tr-TR')} görev`, listCount: (n: number) => `${n.toLocaleString('tr-TR')} aktif liste`, selectHouse: (name: string) => `Haneyi seç: ${name}`,
  progress: 'Alışveriş ilerlemesi', invitationLabel: 'Kopyalanabilir özel davet bağlantısı', decimalHint: 'Ondalık için virgül veya nokta kullanın; binlik ayırıcı kullanmayın.',
};
export const uxEn: CatalogShape<typeof uxTr> = {
  account: 'Account', application: 'App', help: 'Help', legal: 'Legal', session: 'Session', english: 'English', languageNote: 'Language is shared by accounts on this device. It contains no account or household data.', languageSaveError: 'Language changed for this session, but saving could not be confirmed. Select it again later.',
  guide: 'How to Use EVORA', next: 'Next', previous: 'Back', close: 'Close', step: (n, total) => `Step ${n} of ${total}`,
  welcome: 'Welcome to EVORA', welcomeBody: 'Manage household tasks and shopping, on your own or together.',
  guideSteps: [
    { title: 'Welcome to EVORA', body: 'See tasks and shopping for your active household on Today. User data is loaded from the server.' },
    { title: 'Set up your household', body: 'Create a household or join through a secure invitation. You do not need an invitation to start on your own.' },
    { title: 'Invite members', body: 'The Owner can create and share an invitation from Household and members. Share it only with people you trust.' },
    { title: 'Create a shared list', body: 'Choose New list in Shopping. Active household members share the same list.' },
    { title: 'Add and complete items', body: 'Enter the item name, quantity and optional unit. Mark it completed after buying it. On a conflict, load the current record.' },
    { title: 'Share a task', body: 'Create a task in Tasks and assign an active member, or leave it unassigned.' },
    { title: 'Set a date and repeat', body: 'Choose the due date and time, and optionally repeat daily, weekly or monthly. Repeats use the UTC calendar, so local time can change.' },
    { title: 'Follow the history', body: 'Open a task to see who completed it and when. You can undo a one-off completion; recurring tasks get their next date from the server.' },
  ],
  kvkk: 'KVKK Information Notice', privacy: 'Privacy Policy', draft: 'Draft · Legal review pending', legalBefore: 'Read the information notice and privacy policy before entering personal information. These links do not constitute an explicit consent request.',
  comingSoon: 'Coming soon', notificationsSoon: 'Notifications are not available yet. No permission is requested and no notification is sent.', date: 'Due date', time: 'Time', chooseDate: 'Choose date', chooseTime: 'Choose time', select: 'Select', clear: 'Clear', notSelected: 'Not selected', pickerUnavailable: 'The native picker is unavailable on this platform. Use the Android or iOS app.', nativeLocale: 'Month and weekday names in the system calendar follow the device’s app language.',
  taskCount: n => `${n.toLocaleString('en-US')} tasks`, listCount: n => `${n.toLocaleString('en-US')} active lists`, selectHouse: name => `Select household: ${name}`, progress: 'Shopping progress', invitationLabel: 'Selectable private invitation link', decimalHint: 'Use a dot or comma for decimals; do not use thousands separators.',
};
