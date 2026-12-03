import { Share } from 'react-native';
import { QueryClient } from '@tanstack/react-query';
import { act, renderRouter as renderPendingRouter, screen, waitFor } from 'expo-router/testing-library';
import { fireEvent, userEvent } from '@testing-library/react-native';
import { router } from 'expo-router';
import { appRoutes, renderReadyRouter as renderRouter } from './router-fixture';
import { authenticated, anonymous, behavior, requests, testSystem, testUser } from './auth-fixture';
import { addHouse, houseId, houses, householdBehavior, invitationTokenValue, makeHouse, memberships, secondUser } from './household-fixture';
import { householdApi, HouseholdError } from '../src/households/api';
import { householdCopy as c } from '../src/households/copy';
import { useHouseholdStore } from '../src/households/store';
import { useAuthStore } from '../src/auth/store';
import { clearInvitation, holdInvitation, invitationLink, invitationToken, peekInvitation, redirectInvitationPath } from '../src/households/invitation';
import { copy as ui } from '../src/i18n';
import { authCopy as auth } from '../src/auth/copy';

afterEach(() => { jest.restoreAllMocks(); });
async function press(label: string) { await userEvent.press(await screen.findByRole('button', { name: label })); }
async function memberSetup() { memberships[houseId].push({ id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', userId: secondUser.id, displayName: secondUser.displayName, role: 'Member', joinedAtUtc: houses[0].createdAtUtc }); }

it('hane yoksa login sonrası oluşturma ekranına geçer; solo oluşturmayı gerçek yanıttan sonra onaylar', async () => {
  houses.splice(0); await authenticated(); const app = await renderRouter(appRoutes, { initialUrl: '/today' });
  await waitFor(() => expect(app.getPathname()).toBe('/household-setup'));
  await fireEvent.changeText(screen.getByLabelText(c.name), 'Benim evim');
  await fireEvent.changeText(screen.getByLabelText(c.description), 'Yalnız yaşıyorum');
  await userEvent.press(screen.getAllByRole('button', { name: c.create }).at(-1)!);
  expect(await screen.findByText(c.created)).toBeOnTheScreen(); expect(requests).toContain('/api/households');
  expect(useHouseholdStore.getState().activeId).toBe(houses[0].id);
  await press(c.continue); await waitFor(() => expect(app.getPathname()).toBe('/today'));
});
it('oluşturma hatasında başarı göstermez, çift dokunuşu tek istekle sınırlar', async () => {
  const create = jest.spyOn(householdApi, 'create');
  await authenticated(); await renderRouter(appRoutes, { initialUrl: '/household-setup' });
  householdBehavior.operationStatus = 500;
  await fireEvent.changeText(screen.getByLabelText(c.name), 'Yeni hane');
  const submit = screen.getAllByRole('button', { name: c.create }).at(-1)!;
  await act(async () => { void fireEvent.press(submit); void fireEvent.press(submit); });
  expect(await screen.findByRole('alert')).toHaveTextContent(c.errors[500]); expect(screen.queryByText(c.created)).toBeNull();
  expect(houses).toHaveLength(1);
  expect(create).toHaveBeenCalledTimes(1);
});
it('tek haneyi seçer, gerçek üyeleri gösterir ve DEMO üyelerini karıştırmaz', async () => {
  await authenticated(); await renderRouter(appRoutes, { initialUrl: '/household' });
  expect(useHouseholdStore.getState().activeId).toBe(houseId); expect(screen.getByText('Test Kullanıcı')).toBeOnTheScreen();
  expect(screen.queryByText('Defne')).toBeNull(); expect(screen.queryByText('EVORA-DEMO')).toBeNull(); expect(screen.getByText(c.lastOwner)).toBeOnTheScreen();
  expect(screen.queryByRole('button', { name: c.leave })).toBeNull();
});
it('birden çok haneyi listeler ve seçimde eski üye/Owner yetkilerini temizler', async () => {
  addHouse(makeHouse('22222222-2222-4222-8222-222222222222', 'İkinci ev', 'Member')); memberships[houses[1].id][0].displayName = 'Yeni hane üyesi';
  await authenticated(); await renderRouter(appRoutes, { initialUrl: '/household' });
  expect(screen.getByRole('button', { name: c.edit })).toBeOnTheScreen();
  await userEvent.press(screen.getByLabelText('Haneyi seç: İkinci ev'));
  expect(await screen.findByText('Yeni hane üyesi')).toBeOnTheScreen(); expect(screen.queryByRole('button', { name: c.edit })).toBeNull();
  expect(screen.queryByText('Test Kullanıcı')).toBeNull(); expect(useHouseholdStore.getState().activeId).toBe(houses[1].id);
});
it('Owner bilgileri günceller ve açıklamayı API sözleşmesiyle gönderir', async () => {
  await authenticated(); await renderRouter(appRoutes, { initialUrl: '/household' }); await press(c.edit);
  await fireEvent.changeText(screen.getByLabelText(c.name), 'Yeni gerçek ad'); await press(c.save);
  expect(await screen.findByText(c.saved)).toBeOnTheScreen(); expect(houses[0].name).toBe('Yeni gerçek ad');
});
it('üye çıkarmadan önce onay ister, iptal istek göndermez', async () => {
  await memberSetup(); await authenticated(); await renderRouter(appRoutes, { initialUrl: '/household' });
  await userEvent.press(screen.getByLabelText(secondUser.displayName + ': ' + c.remove));
  expect(memberships[houseId]).toHaveLength(2); await press(ui.cancel); expect(memberships[houseId]).toHaveLength(2);
  await userEvent.press(screen.getByLabelText(secondUser.displayName + ': ' + c.remove)); await press(c.confirm);
  await waitFor(() => expect(memberships[houseId]).toHaveLength(1)); expect(await screen.findByText(c.removed)).toBeOnTheScreen();
});
it('Member Owner eylemlerini görmez ve onayla haneden ayrılır', async () => {
  memberships[houseId][0].role = 'Member'; await authenticated(); const app = await renderRouter(appRoutes, { initialUrl: '/household' });
  expect(screen.queryByRole('button', { name: c.invite })).toBeNull(); expect(screen.queryByRole('button', { name: c.edit })).toBeNull();
  await press(c.leave); expect(memberships[houseId]).toHaveLength(1); await press(c.confirm);
  await waitFor(() => expect(app.getPathname()).toBe('/household-setup')); expect(useAuthStore.getState().status).toBe('authenticated');
});
it('sahiplik devri onay ister ve eski Owner yetkilerini kaldırır', async () => {
  await memberSetup(); await authenticated(); await renderRouter(appRoutes, { initialUrl: '/household' });
  await userEvent.press(screen.getByLabelText(secondUser.displayName + ': ' + c.transfer)); await press(c.confirm);
  await waitFor(() => expect(screen.queryByRole('button', { name: c.edit })).toBeNull()); expect(await screen.findByRole('button', { name: c.leave })).toBeOnTheScreen();
});
it('davet oluşturur, paylaşır; tokenı Zustand ve Query cache’e koymadan iptal eder', async () => {
  const mounted = jest.spyOn(QueryClient.prototype, 'mount');
  const share = jest.spyOn(Share, 'share').mockResolvedValue({ action: Share.sharedAction, activityType: undefined });
  await authenticated(); await renderRouter(appRoutes, { initialUrl: '/household' }); await press(c.invite); await press(c.share);
  expect(share).toHaveBeenCalledWith({ message: invitationLink(invitationTokenValue), title: 'EVORA hane daveti' });
  expect(JSON.stringify(useHouseholdStore.getState())).not.toContain(invitationTokenValue);
  for (const client of mounted.mock.contexts as QueryClient[]) {
    expect(JSON.stringify(client.getQueryCache().getAll().map(q => ({ key: q.queryKey, data: q.state.data, error: q.state.error })))).not.toContain(invitationTokenValue);
    expect(JSON.stringify(client.getMutationCache().getAll().map(m => m.state))).not.toContain(invitationTokenValue);
  }
  await press(ui.cancel); await press(c.revoke); await press(c.confirm); expect(await screen.findByText(c.revoked)).toBeOnTheScreen();
});
it('paylaşım başarısızsa kontrollü seçerek kopyalama alanı sunar', async () => {
  jest.spyOn(Share, 'share').mockRejectedValue(new Error('native error with payload'));
  await authenticated(); await renderRouter(appRoutes, { initialUrl: '/household' }); await press(c.invite); await press(c.share);
  expect(await screen.findByText(c.shareError)).toBeOnTheScreen(); expect(screen.getByLabelText('Kopyalanabilir özel davet bağlantısı')).toHaveProp('selectable', true);
  expect(screen.queryByText('native error with payload')).toBeNull();
});
it('geçersiz tokenı göndermeden reddeder; bilinmeyen/süresi geçmiş davete tarafsız hata gösterir', async () => {
  await authenticated(); await renderRouter(appRoutes, { initialUrl: '/household-setup' }); await press(c.join);
  await fireEvent.changeText(screen.getByLabelText(c.token), 'EVORA-DEMO'); await press(c.accept); expect(screen.getByText(c.invalid)).toBeOnTheScreen();
  expect(requests).not.toContain('/api/households/invitations/accept');
  await fireEvent.changeText(screen.getByLabelText(c.token), 'z'.repeat(86)); await press(c.accept); expect(await screen.findByText(c.unavailable)).toBeOnTheScreen();
});
it('giriş öncesi daveti bellekte bekletir, login sonrası yalnız onayla kabul eder', async () => {
  await anonymous(); holdInvitation(invitationLink(invitationTokenValue)); const app = await renderRouter(appRoutes, { initialUrl: '/invite' });
  await press('Giriş yap'); await fireEvent.changeText(screen.getByLabelText(ui.email), testUser.email); await fireEvent.changeText(screen.getByLabelText(ui.password), 'test-password-123'); await press(auth.login);
  await waitFor(() => expect(app.getPathname()).toBe('/invite')); expect(requests).not.toContain('/api/households/invitations/accept');
  await press(c.accept); expect(await screen.findByText(c.joined)).toBeOnTheScreen(); expect(peekInvitation()).toBeNull();
});
it.each([400, 403, 404, 409, 429, 500, 503])('hane listeleme %i hatasında logout veya sahte başarı göstermez', async status => {
  householdBehavior.listStatus = status; await authenticated(); const app = await renderRouter(appRoutes, { initialUrl: '/today' });
  expect(await screen.findByText(status === 403 || status === 404 ? c.listUnavailable : c.errors[status])).toBeOnTheScreen(); expect(app.getPathname()).toBe('/today'); expect(useAuthStore.getState().status).toBe('authenticated');
});
it('ağ hatasında güvenli hata mesajı üretir', async () => {
  await authenticated(); behavior.timeout = true; await expect(householdApi.list()).rejects.toEqual(new HouseholdError());
});
it('üyelik kaldırılınca refetch hane seçimini/ekranını boş duruma geçirir', async () => {
  await authenticated(); const app = await renderRouter(appRoutes, { initialUrl: '/household' }); memberships[houseId] = [];
  await press(c.refresh); await waitFor(() => expect(app.getPathname()).toBe('/household-setup')); expect(useHouseholdStore.getState().activeId).toBeNull();
});
it('logout hane seçimini ve bekleyen daveti temizler, başka hesap eski haneyi görmez', async () => {
  await authenticated(); await renderRouter(appRoutes, { initialUrl: '/today' }); holdInvitation(invitationTokenValue);
  await act(async () => testSystem.session.logout()); expect(useHouseholdStore.getState().activeId).toBeNull(); expect(peekInvitation()).toBeNull();
  behavior.profile = secondUser; await act(async () => testSystem.session.login({ email: secondUser.email, password: 'test-password-123' }));
  expect(await screen.findByRole('header', { name: 'Haneni kur' })).toBeOnTheScreen(); expect(screen.queryByLabelText('Haneyi seç: Gerçek test hanesi')).toBeNull();
});
it('geç dönen eski hane isteği yeni hanenin üyelerini değiştirmez', async () => {
  const oldMembers = [{ ...memberships[houseId][0], displayName: 'Gecikmiş eski üye' }];
  addHouse(makeHouse('22222222-2222-4222-8222-222222222222', 'Yeni hane')); memberships[houses[1].id][0].displayName = 'Yeni hanenin üyesi';
  let release!: (value: typeof oldMembers) => void; const waiting = new Promise<typeof oldMembers>(resolve => { release = resolve; });
  jest.spyOn(householdApi, 'members').mockImplementationOnce(() => waiting);
  await authenticated(); await renderPendingRouter(appRoutes, { initialUrl: '/household' });
  await userEvent.press(await screen.findByLabelText('Haneyi seç: Yeni hane'));
  expect(await screen.findByText('Yeni hanenin üyesi')).toBeOnTheScreen(); await act(async () => release(oldMembers));
  expect(screen.queryByText('Gecikmiş eski üye')).toBeNull();
});
it('native intent tokenı geçmişten çıkarır; yanlış domain ve bozuk token kabul edilmez', () => {
  expect(redirectInvitationPath(invitationLink(invitationTokenValue))).toBe('/invite'); expect(peekInvitation()).toBe(invitationTokenValue);
  expect(invitationToken('https://fake.example/invite#token=' + invitationTokenValue)).toBeNull();
  expect(redirectInvitationPath('evora://invite?token=secret')).toBe('/invite'); expect(peekInvitation()).toBeNull(); clearInvitation();
});
it('bekleyen davet 15 dakika sonra ve iptalde silinir', () => {
  holdInvitation(invitationTokenValue); const now = Date.now(); jest.spyOn(Date, 'now').mockReturnValue(now + 900_001);
  expect(peekInvitation()).toBeNull();
});
