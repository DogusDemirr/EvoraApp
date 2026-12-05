import { currentLocale } from '../i18n/runtime';
const tr = {
  edit: 'Profil fotoğrafını düzenle', title: 'Profil fotoğrafı', choose: 'Galeriden fotoğraf seç', change: 'Fotoğrafı değiştir', remove: 'Fotoğrafı kaldır', cancel: 'İptal',
  confirm: 'Profil fotoğrafınız kaldırılsın mı?', uploading: 'Fotoğraf yükleniyor', removing: 'Fotoğraf kaldırılıyor', retry: 'Fotoğrafı yeniden yükle',
  permission: 'Fotoğraf erişimine izin verilmedi. Telefon ayarlarından fotoğraf iznini kontrol edin.', size: 'En fazla 5 MB fotoğraf seçin.', type: 'Yalnız JPEG ve PNG fotoğrafları desteklenir.',
  network: 'Fotoğraf işlemi tamamlanamadı. Bağlantınızı kontrol edip yeniden deneyin. Mevcut fotoğrafınız değiştirilmediği sürece gösterilmeye devam eder.',
  unavailable: 'Profil fotoğrafı bu ortamda kullanılamıyor.', note: 'JPEG veya PNG · En fazla 5 MB · Kare kırpma',
};
const en: Record<keyof typeof tr, string> = {
  edit: 'Edit profile photo', title: 'Profile photo', choose: 'Choose photo from gallery', change: 'Change photo', remove: 'Remove photo', cancel: 'Cancel',
  confirm: 'Remove your profile photo?', uploading: 'Uploading photo', removing: 'Removing photo', retry: 'Reload profile photo',
  permission: 'Photo access was denied. Check photo permissions in your phone settings.', size: 'Choose a photo up to 5 MB.', type: 'Only JPEG and PNG photos are supported.',
  network: 'The photo operation could not be completed. Check your connection and try again. Your previous photo stays visible until it is replaced.',
  unavailable: 'Profile photos are unavailable in this environment.', note: 'JPEG or PNG · Up to 5 MB · Square crop',
};
export const avatarCopy = () => currentLocale() === 'en' ? en : tr;
