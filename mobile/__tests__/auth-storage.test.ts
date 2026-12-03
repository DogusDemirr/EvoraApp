import * as SecureStore from 'expo-secure-store';
import { secureTokens } from '../src/auth/storage';

const saved = { version: 1 as const, apiOrigin: 'https://api.example.test', refreshToken: 'a'.repeat(86) };
beforeEach(() => { jest.mocked(SecureStore.getItemAsync).mockReset(); jest.mocked(SecureStore.setItemAsync).mockReset(); jest.mocked(SecureStore.deleteItemAsync).mockReset(); });
describe('Native SecureStore adapter contract (hardware mocked)', () => {
  it('sadece refresh ve API origin metadata bilgisini device-only seçeneklerle yazar', async () => {
    await secureTokens.write(saved);
    expect(SecureStore.setItemAsync).toHaveBeenCalledWith('evora.auth.refresh.v1', JSON.stringify(saved), expect.objectContaining({ keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY, requireAuthentication: false }));
  });
  it('kayıt yoksa oturum döndürmez', async () => {
    jest.mocked(SecureStore.getItemAsync).mockResolvedValue(null); expect(await secureTokens.read()).toBeNull();
  });
  it('geçerli refresh kaydını okur', async () => {
    jest.mocked(SecureStore.getItemAsync).mockResolvedValue(JSON.stringify(saved)); expect(await secureTokens.read()).toEqual(saved);
  });
  it('geçersiz/tombstone kaydı temizler; oturum açmaz', async () => {
    jest.mocked(SecureStore.getItemAsync).mockResolvedValue('{"signedOut":true}'); expect(await secureTokens.read()).toBeNull(); expect(SecureStore.deleteItemAsync).toHaveBeenCalled();
  });
  it('delete başarısızsa eski refresh tokenın üstüne signed-out tombstone yazar', async () => {
    jest.mocked(SecureStore.deleteItemAsync).mockRejectedValue(new Error('device error')); await secureTokens.clear(); expect(SecureStore.setItemAsync).toHaveBeenCalledWith('evora.auth.refresh.v1', '{"signedOut":true}', expect.any(Object));
  });
  it('her iki temizleme yöntemi de başarısızsa hatayı oturum katmanına iletir', async () => {
    jest.mocked(SecureStore.deleteItemAsync).mockRejectedValue(new Error('device error')); jest.mocked(SecureStore.setItemAsync).mockRejectedValue(new Error('device error')); await expect(secureTokens.clear()).rejects.toThrow();
  });
});
