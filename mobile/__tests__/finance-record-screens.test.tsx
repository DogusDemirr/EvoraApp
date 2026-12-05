import { act, screen, waitFor } from 'expo-router/testing-library';
import { fireEvent } from '@testing-library/react-native';
import { userEvent } from '@testing-library/react-native';
import * as SecureStore from 'expo-secure-store';
import { router } from 'expo-router';
import { appRoutes, renderReadyRouter } from './router-fixture';
import { authenticated, anonymous, behavior, testSystem, testUser } from './auth-fixture';
import { recordBehavior, recordCalls, recordSpaces, records } from './finance-records-fixture';
import { financeBehavior, financeCalls, financeCategoryId, personalSpaceId, sharedSpaceId } from './finance-fixture';
import { houseId, houses, memberships, secondUser } from './household-fixture';
import { recordCopy } from '../src/finance/record-copy';
import { financeCopy } from '../src/finance/copy';
import { useFinanceSelection, selectFinance } from '../src/finance/selection';
import { useAuthStore } from '../src/auth/store';
import { financeRecordsApi } from '../src/finance/records-api';
import { usePreferences } from '../src/state/preferences';
jest.mock('expo-crypto',()=>{let n=0;return {randomUUID:()=>`dddddddd-dddd-4ddd-8ddd-${String(++n).padStart(12,'0')}`};});
beforeEach(async()=>{
  jest.mocked(SecureStore.getItemAsync).mockResolvedValue(null); jest.mocked(SecureStore.setItemAsync).mockResolvedValue();
  await authenticated(); useFinanceSelection.setState({user:null,epoch:-1,household:null,revision:0,failed:false});
});
const c=()=>recordCopy();
async function ready(){await renderReadyRouter(appRoutes,{initialUrl:'/finance'}); await screen.findByText(c().history); await waitFor(()=>expect(screen.queryByText(c().loading)).toBeNull());}
async function open(kind:'expense'|'income'='expense') {await userEvent.press(screen.getAllByRole('button',{name:kind==='expense'?c().addExpense:c().addIncome})[0]); await screen.findByLabelText(c().amount);}
async function fill(amount='20,00',kind:'expense'|'income'='expense') {
  await userEvent.type(screen.getByLabelText(c().amount),amount);
  if(kind==='expense') await userEvent.press(screen.getByRole('radio',{name:'Market'}));
  else await userEvent.type(screen.getByLabelText(c().source),'Maaş');
}
const posts=()=>recordCalls.filter(x=>x.config.method==='post' && /\/(expenses|incomes)$/.test(x.config.url!));
async function saved(){await waitFor(()=>expect(screen.getAllByText(c().saved).length).toBeGreaterThan(0));}
it('creates a Personal Posted Purchase using the real DTO and refreshes reports',async()=>{
  await ready(); const before=financeCalls.filter(x=>x.url.includes('/reports/')).length;
  await open(); await fill(); await userEvent.press(screen.getByRole('button',{name:c().save})); await saved();
  expect(posts()).toHaveLength(1); expect(posts()[0].config.url).toBe('/api/me/finance/expenses');
  expect(posts()[0].body).toMatchObject({amount:'20.00',categoryId:financeCategoryId,kind:'Purchase',status:'Posted',refundOfExpenseId:null});
  expect(typeof posts()[0].body.clientRequestId).toBe('string'); expect(financeCalls.filter(x=>x.url.includes('/reports/')).length).toBeGreaterThan(before);
});
it('creates a Shared expense only after explicit selection',async()=>{
  await ready(); await userEvent.press(screen.getByRole('radio',{name:`${financeCopy().shared} · ${houses[0].name}`}));
  await waitFor(()=>expect(screen.getAllByRole('button',{name:c().addExpense}).length).toBeGreaterThan(0));
  await open(); await fill(); await userEvent.press(screen.getByRole('button',{name:c().save})); await saved();
  expect(posts()[0].config.url).toBe(`/api/households/${houseId}/finance/expenses`); expect(records.has(sharedSpaceId+':expenses')).toBe(true);
});
it('creates Income with sourceLabel and no category/unsupported description',async()=>{
  await ready(); await open('income'); expect(screen.queryByRole('radio',{name:'Market'})).toBeNull();
  await fill('150,00','income'); await userEvent.press(screen.getByRole('button',{name:c().save})); await saved();
  expect(posts()[0].body).toMatchObject({amount:'150.00',sourceLabel:'Maaş',status:'Posted'}); expect(posts()[0].body).not.toHaveProperty('categoryId');
});
it('does not submit invalid amount or missing expense category',async()=>{
  await ready(); await open(); await userEvent.type(screen.getByLabelText(c().amount),'1.000'); await userEvent.press(screen.getByRole('button',{name:c().save}));
  await waitFor(()=>expect(screen.getAllByText(c().invalid).length).toBeGreaterThan(0)); expect(posts()).toHaveLength(0);
});
it('blocks double submission and recovers an uncertain create once with identical payload/id',async()=>{
  await ready(); recordBehavior.unknownAfterCommit=true; await open(); await fill();
  await userEvent.press(screen.getByRole('button',{name:c().save})); await screen.findByText(c().unknown);
  expect(screen.getByLabelText(c().amount).props.editable).toBe(false); await userEvent.press(screen.getByRole('button',{name:c().retry})); await saved();
  expect(posts()).toHaveLength(2); expect(posts()[0].body).toEqual(posts()[1].body); expect(records.get(personalSpaceId+':expenses')).toHaveLength(1);
});
it('keeps uncertain attempt and draft through closing/reopening and requires explicit new operation',async()=>{
  await ready(); recordBehavior.unknownAfterCommit=true; await open(); await fill(); await userEvent.press(screen.getByRole('button',{name:c().save})); await screen.findByText(c().unknown);
  await userEvent.press(screen.getByRole('button',{name:c().closeUnknown})); await open(); expect(screen.getByLabelText(c().amount)).toHaveDisplayValue('20,00');
  await userEvent.press(screen.getByRole('button',{name:c().newOperation})); await userEvent.clear(screen.getByLabelText(c().amount)); await userEvent.type(screen.getByLabelText(c().amount),'30,00');
  await userEvent.press(screen.getByRole('button',{name:c().save})); await saved(); expect(posts()[0].body.clientRequestId).not.toBe(posts()[1].body.clientRequestId);
});
it('preserves a draft on 409, loads the server version and requires explicit review/save',async()=>{
  const scope={kind:'Personal' as const,userId:testUser.id}; const space=await financeRecordsApi.setup(scope,'TRY','Europe/Istanbul');
  await financeRecordsApi.create(scope,space,'expenses',{amount:'20.00',currencyCode:'TRY',occurredOn:'2026-12-05',categoryId:financeCategoryId,kind:'Purchase',refundOfExpenseId:null,status:'Posted',description:null},'dddddddd-dddd-4ddd-8ddd-000000009999');
  await ready(); await userEvent.press((await screen.findAllByRole('button',{name:/^Düzenle ·/}))[0]); await screen.findByLabelText(c().amount);
  await userEvent.clear(screen.getByLabelText(c().amount)); await userEvent.type(screen.getByLabelText(c().amount),'35,00'); recordBehavior.status=409;
  await userEvent.press(screen.getByRole('button',{name:c().save})); await screen.findByText(c().conflict); expect(screen.getByLabelText(c().amount)).toHaveDisplayValue('35,00');
  recordBehavior.status=200; records.get(personalSpaceId+':expenses')![0].concurrencyToken='AAAAAAAAAAI=';
  await userEvent.press(screen.getByRole('button',{name:c().reload})); await screen.findByText(c().current); expect(recordCalls.filter(x=>x.config.method==='put')).toHaveLength(1);
  await userEvent.press(screen.getByRole('button',{name:c().acceptVersion})); expect(screen.getByLabelText(c().amount)).toHaveDisplayValue('35,00');
  await userEvent.press(screen.getByRole('button',{name:c().save})); await saved(); expect(recordCalls.filter(x=>x.config.method==='put').at(-1)?.config.headers.get('If-Match')).toBe('"AAAAAAAAAAI="');
});
it('offers explicit currency/time zone setup without automatic POST',async()=>{
  financeBehavior.spaceStatus=404; await renderReadyRouter(appRoutes,{initialUrl:'/finance'}); await screen.findByRole('button',{name:c().setup});
  expect(recordCalls.filter(x=>x.config.method==='post')).toHaveLength(0);
  await userEvent.press(screen.getByRole('button',{name:c().setup})); await screen.findByText(c().history);
  expect(recordCalls.find(x=>x.config.method==='post')?.body).toMatchObject({currencyCode:'TRY'});
});
it('does not offer Shared setup to a Member',async()=>{
  houses[0].role='Member'; memberships[houseId][0].role='Member'; await ready(); financeBehavior.spaceStatus=404;
  await userEvent.press(screen.getByRole('radio',{name:`${financeCopy().shared} · ${houses[0].name}`})); await screen.findByText(c().ownerOnly);
  expect(screen.queryByRole('button',{name:c().setup})).toBeNull();
});
it('drops an open form on FinanceSpace switch without posting to the new scope',async()=>{
  await ready(); await open(); await fill();
  await act(async()=>{selectFinance(testUser.id,testSystem.session.epoch(),houseId);});
  await waitFor(()=>expect(screen.queryByLabelText(c().amount)).toBeNull()); expect(posts()).toHaveLength(0);
});
it('rejects old account UI on logout/login while finance is open',async()=>{
  await ready(); await open(); await fill(); await act(async()=>{await anonymous();});
  await waitFor(()=>expect(screen.queryByLabelText(c().amount)).toBeNull());
  behavior.profile=secondUser; await act(async()=>{await testSystem.session.login({email:secondUser.email,password:'test-only'});});
  expect(useAuthStore.getState().user?.id).toBe(secondUser.id); expect(posts()).toHaveLength(0);
});
it('does not allow a revoked membership to submit an old Shared draft',async()=>{
  await ready(); await userEvent.press(screen.getByRole('radio',{name:`${financeCopy().shared} · ${houses[0].name}`})); await open(); await fill();
  houses.splice(0); recordBehavior.status=403;
  await userEvent.press(screen.getByRole('button',{name:c().save}));
  await waitFor(()=>expect(screen.queryByLabelText(c().amount)).toBeNull()); expect(records.get(sharedSpaceId+':expenses')??[]).toHaveLength(0); expect(useAuthStore.getState().status).toBe('authenticated');
});
it('acquires a synchronous create lock before two presses and ignores a late response after scope switch',async()=>{
  await ready(); await open(); await fill(); let release!:()=>void; const gate=new Promise<void>(resolve=>{release=resolve;}); recordBehavior.delay=()=>gate;
  await act(async()=>{fireEvent.press(screen.getByRole('button',{name:c().save}));fireEvent.press(screen.getByRole('button',{name:c().save}));});
  await waitFor(()=>expect(posts()).toHaveLength(1));
  await act(async()=>{selectFinance(testUser.id,testSystem.session.epoch(),houseId);}); recordBehavior.delay=null;
  await act(async()=>{release();}); await waitFor(()=>expect(screen.queryByLabelText(c().amount)).toBeNull());
  expect(screen.queryByText(c().saved)).toBeNull(); expect(posts()).toHaveLength(1); expect(useAuthStore.getState().status).toBe('authenticated');
});
it('keeps five tabs, photo navigation and the session after switching away from Finance',async()=>{
  await ready(); for(const name of ['tab-today','tab-shopping','tab-tasks','tab-finance','tab-more']) expect(screen.getByTestId(name)).toBeTruthy();
  await act(async()=>router.navigate('/(tabs)/more')); await act(async()=>router.navigate('/settings'));
  expect(await screen.findByRole('button',{name:'Profil fotoğrafını düzenle'})).toBeTruthy(); expect(useAuthStore.getState().status).toBe('authenticated');
});
it('uses English controls and preserves dark theme',async()=>{
  jest.mocked(SecureStore.getItemAsync).mockImplementation(async key=>key==='evora.preferences.language.v1'?'en':null);
  usePreferences.setState({locale:'en',languagePreference:'en',theme:'dark'}); await ready(); await open('income'); await fill('12.50','income');
  await userEvent.press(screen.getByRole('button',{name:c().save})); await saved(); expect(posts()[0].body.amount).toBe('12.50');
});
it('never reinterprets a saved TRY draft as EUR when the empty space currency changes',async()=>{
  await ready(); await open(); await fill(); await userEvent.press(screen.getByRole('button',{name:c().cancel}));
  recordSpaces.set('/api/me/finance/space',{id:personalSpaceId,userId:testUser.id,householdId:null,currencyCode:'EUR',reportTimeZone:'Europe/Istanbul'});
  await userEvent.press(screen.getByRole('button',{name:financeCopy().refresh})); await waitFor(()=>expect(screen.getAllByText('EUR').length).toBeGreaterThan(0));
  await open(); expect(screen.getByLabelText(c().amount)).toHaveDisplayValue(''); expect(posts()).toHaveLength(0);
});
