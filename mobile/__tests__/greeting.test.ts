import { getGreeting, getGreetingName, getGreetingPeriod, getGreetingUpdateDelay } from '../src/greeting/greeting';

const local = (hour: number, minute = 0, second = 0) => new Date(2026, 10, 25, hour, minute, second);
describe('Yerel saat ve güvenli görünen ad', () => {
  it.each([
    [0, 0, 'İyi geceler, Doğuş!'], [4, 59, 'İyi geceler, Doğuş!'], [5, 0, 'Günaydın, Doğuş!'],
    [10, 59, 'Günaydın, Doğuş!'], [11, 0, 'İyi günler, Doğuş!'], [17, 59, 'İyi günler, Doğuş!'],
    [18, 0, 'İyi akşamlar, Doğuş!'], [21, 59, 'İyi akşamlar, Doğuş!'], [22, 0, 'İyi geceler, Doğuş!'], [23, 59, 'İyi geceler, Doğuş!'],
  ] as const)('%i:%i sınırı doğru karşılama verir', (hour, minute, expected) => {
    expect(getGreeting(local(hour, minute), 'Doğuş')).toBe(expected);
  });
  it('23:59 → 00:00 geçişinde gece mesajını korur', () => {
    expect(getGreeting(local(23, 59), 'Işıl')).toBe('İyi geceler, Işıl!');
    expect(getGreeting(new Date(2026, 10, 26, 0, 0), 'Işıl')).toBe('İyi geceler, Işıl!');
  });
  it.each(['Doğuş', 'İpek', 'Işıl', 'Şule', 'Çağrı', 'Özge', 'Ümit'])('%s Türkçe yazımını değiştirmez', name => {
    expect(getGreeting(local(8), name)).toBe(`Günaydın, ${name}!`);
  });
  it('boşlukları ve görünmez kontrol karakterlerini temizler; ilk adı seçer', () => {
    expect(getGreetingName('  Doğuş\t  Yılmaz \n')).toBe('Doğuş');
    expect(getGreetingName('\u202Eİpek\u200B  Şen')).toBe('İpek');
    expect(getGreetingName('I\u0307pek')).toBe('İpek');
  });
  it.each([undefined, null, '', ' \t\n', '\u200B\u202E'])('ad yoksa nötr mesaj verir (%s)', name => {
    expect(getGreeting(local(8), name)).toBe('Merhaba!');
  });
  it('adın içindeki replacement karakterlerini şablon olarak yorumlamaz', () => {
    expect(getGreeting(local(11), '$&')).toBe('İyi günler, $&!');
  });
  it('UTC saati yerine Date nesnesinin yerel saatini kullanır', () => {
    const date = local(8); const utc = jest.spyOn(date, 'getUTCHours').mockImplementation(() => { throw new Error('UTC should not be read'); });
    expect(getGreetingPeriod(date)).toBe('morning'); expect(utc).not.toHaveBeenCalled();
  });
  it.each([[4, 59, 59], [10, 59, 59], [17, 59, 59], [21, 59, 59]] as const)('%i:%i:%i sınırına tek saniye kala kısa zamanlayıcı kurar', (hour, minute, second) => {
    expect(getGreetingUpdateDelay(local(hour, minute, second))).toBe(1000);
  });
  it('uzak sınırlarda dakika kontrolüyle saat/saat dilimi değişimini yakalar', () => {
    expect(getGreetingUpdateDelay(local(12, 30))).toBe(60_000);
    expect(getGreetingUpdateDelay(local(23, 59, 59))).toBe(60_000);
  });
});
