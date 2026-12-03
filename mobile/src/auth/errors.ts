import axios from 'axios';
export class AuthError extends Error {
  constructor(public readonly code: string, message: string, public readonly status?: number) { super(message); this.name = 'AuthError'; }
}
// Axios request/config may contain credentials: never retain them in UI/cache errors.
export function safeError(error: unknown): AuthError {
  if (error instanceof AuthError) return error;
  if (axios.isAxiosError(error)) {
    const status = error.response?.status;
    const messages: Record<number, string> = { 400: 'Bilgileri ve parola kurallarını kontrol edin.', 401: 'Bilgiler geçersiz veya oturumun süresi doldu. Yeniden giriş yapın.', 409: 'Bu e-posta ile kayıt oluşturulamıyor. Giriş yapmayı deneyin.', 429: 'Çok fazla deneme yapıldı. Bir süre sonra tekrar deneyin.', 503: 'Parola sıfırlama hizmeti şu anda kullanılamıyor. E-posta gönderildiği doğrulanmadı.' };
    return new AuthError(status ? 'http' : 'network', status ? (messages[status] ?? 'Sunucu işlemi tamamlayamadı. Daha sonra deneyin.') : error.code === 'ECONNABORTED' ? 'İstek zaman aşımına uğradı. Bağlantınızı kontrol edin.' : 'Sunucuya bağlanılamadı. Ağınızı ve API adresini kontrol edin.', status);
  }
  return new AuthError('unexpected', 'İşlem güvenli biçimde tamamlanamadı. Yeniden deneyin.');
}
export const expired = () => new AuthError('session', 'Oturum sona erdi. Lütfen yeniden giriş yapın.');
