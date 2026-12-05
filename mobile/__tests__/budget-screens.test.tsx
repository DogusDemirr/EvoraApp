import { act, screen, waitFor } from 'expo-router/testing-library';
import { fireEvent, userEvent } from '@testing-library/react-native';
import { appRoutes, renderReadyRouter } from './router-fixture';
import { authenticated, anonymous, testSystem, testUser } from './auth-fixture';
import { budgetBehavior, budgetCalls, budgets } from './budget-fixture';
import { financeCategoryId, personalSpaceId, sharedSpaceId } from './finance-fixture';
import { houseId, houses, memberships } from './household-fixture';
import { budgetApi } from '../src/finance/budget-api';
import { budgetCopy } from '../src/finance/budget-copy';
import { budgetMonth, currentBudgetMonth, type BudgetInput } from '../src/finance/budget-types';
import type { FinanceScope, Space } from '../src/finance/types';
import { categoryName, financeCopy } from '../src/finance/copy';
import { useFinanceSelection, selectFinance } from '../src/finance/selection';
import { useAuthStore } from '../src/auth/store';
import { usePreferences } from '../src/state/preferences';
import * as SecureStore from 'expo-secure-store';
jest.mock('expo-crypto',()=>{let n=0;return {randomUUID:()=>`dddddddd-dddd-4ddd-8ddd-${String(++n).padStart(12,'0')}`};});
beforeEach(async()=>{jest.mocked(SecureStore.getItemAsync).mockResolvedValue(null);await authenticated();useFinanceSelection.setState({user:null,epoch:-1,household:null,revision:0,failed:false});});
const c=()=>budgetCopy(),f=()=>financeCopy();
const scope:FinanceScope={kind:'Personal',userId:testUser.id};const space:Space={id:personalSpaceId,userId:testUser.id,householdId:null,currencyCode:'TRY',reportTimeZone:'Europe/Istanbul'};
const input=():BudgetInput=>({categoryId:financeCategoryId,amount:'100.00',currencyCode:'TRY',periodStart:currentBudgetMonth(),periodEndExclusive:budgetMonth(currentBudgetMonth())!.toDateExclusive,isActive:true});
async function ready(){await renderReadyRouter(appRoutes,{initialUrl:'/finance'});await screen.findByRole('header',{name:c().title});await waitFor(()=>expect(screen.queryByText(c().loading)).toBeNull());}
async function open(){await userEvent.press(screen.getByRole('button',{name:c().add}));await screen.findByLabelText(c().amount);}
async function fill(v='100,00'){await userEvent.type(screen.getByLabelText(c().amount),v);await userEvent.press(screen.getByRole('radio',{name:categoryName('GROCERIES',null)}));}
const posts=()=>budgetCalls.filter(x=>x.config.method==='post');
it('creates a Personal category budget and refreshes its comparison',async()=>{
  await ready();const before=budgetCalls.filter(x=>x.config.url?.endsWith('budget-comparison')).length;await open();await fill();await userEvent.press(screen.getByRole('button',{name:c().save}));await screen.findByText(c().saved);
  expect(posts()).toHaveLength(1);expect(posts()[0].body).toMatchObject({categoryId:financeCategoryId,amount:'100.00',currencyCode:'TRY',periodStart:currentBudgetMonth(),isActive:true});
  await waitFor(()=>expect(budgetCalls.filter(x=>x.config.url?.endsWith('budget-comparison')).length).toBeGreaterThan(before));expect(await screen.findByRole('progressbar',{name:/Market/})).toBeTruthy();
});
it('allows zero but rejects negative values without changing expense rules',async()=>{
  await ready();await open();await fill('-1');await userEvent.press(screen.getByRole('button',{name:c().save}));await screen.findByText(c().invalid);expect(posts()).toHaveLength(0);
  await userEvent.clear(screen.getByLabelText(c().amount));await userEvent.type(screen.getByLabelText(c().amount),'0');await userEvent.press(screen.getByRole('button',{name:c().save}));await screen.findByText(c().saved);expect(posts()[0].body.amount).toBe('0.00');
});
it('creates a Shared budget only following explicit Owner selection',async()=>{
  await ready();await userEvent.press(screen.getByRole('radio',{name:`${f().shared} · ${houses[0].name}`}));await screen.findByRole('button',{name:c().add});await open();await fill();await userEvent.press(screen.getByRole('button',{name:c().save}));await screen.findByText(c().saved);
  expect(posts()[0].config.url).toBe(`/api/households/${houseId}/finance/budgets`);expect(budgets.get(sharedSpaceId)).toHaveLength(1);
});
it('shows Member read-only data without management actions',async()=>{
  const shared:FinanceScope={kind:'Household',householdId:houseId};await budgetApi.create(shared,{...space,id:sharedSpaceId,userId:null,householdId:houseId},input(),'dddddddd-dddd-4ddd-8ddd-000000000999');
  houses[0].role='Member';memberships[houseId][0].role='Member';await ready();await userEvent.press(screen.getByRole('radio',{name:`${f().shared} · ${houses[0].name}`}));await screen.findByText(c().readonly);
  expect(screen.queryByRole('button',{name:c().add})).toBeNull();expect(screen.queryByRole('button',{name:/^Bütçeyi düzenle ·/})).toBeNull();expect(await screen.findByRole('button',{name:/^Değişiklik geçmişi ·/})).toBeTruthy();
});
it('keeps uncertain create payload/id frozen across retry and prevents duplicate writes',async()=>{
  await ready();budgetBehavior.unknownAfterCommit=true;await open();await fill();await userEvent.press(screen.getByRole('button',{name:c().save}));await screen.findByText(c().unknown);
  expect(screen.getByLabelText(c().amount).props.editable).toBe(false);await userEvent.press(screen.getByRole('button',{name:c().retrySame}));await screen.findByText(c().saved);
  expect(posts()).toHaveLength(2);expect(posts()[0].body).toEqual(posts()[1].body);expect(budgets.get(space.id)).toHaveLength(1);
});
it('reports active duplicate 409 without overwriting',async()=>{
  await budgetApi.create(scope,space,input(),'dddddddd-dddd-4ddd-8ddd-000000000999');await ready();await open();await fill('200,00');await userEvent.press(screen.getByRole('button',{name:c().save}));await screen.findByText(c().duplicate);expect(budgets.get(space.id)![0].amount).toBe('100.00');
});
it('preserves an edit draft and requires explicit conflict review before re-saving',async()=>{
  await budgetApi.create(scope,space,input(),'dddddddd-dddd-4ddd-8ddd-000000000999');await ready();await userEvent.press(await screen.findByRole('button',{name:/^Bütçeyi düzenle ·/}));await screen.findByLabelText(c().amount);
  await userEvent.clear(screen.getByLabelText(c().amount));await userEvent.type(screen.getByLabelText(c().amount),'150,00');budgetBehavior.status=409;await userEvent.press(screen.getByRole('button',{name:c().save}));await screen.findByText(c().conflict);expect(screen.getByLabelText(c().amount)).toHaveDisplayValue('150,00');
  budgetBehavior.status=200;budgets.get(space.id)![0].concurrencyToken='AAAAAAAAAAI=';
  await userEvent.press(screen.getByRole('button',{name:c().reload}));await screen.findByText(c().current);await userEvent.press(screen.getByRole('button',{name:c().accept}));expect(screen.getByLabelText(c().amount)).toHaveDisplayValue('150,00');
  await userEvent.press(screen.getByRole('button',{name:c().save}));await screen.findByText(c().saved);expect(budgetCalls.filter(x=>x.config.method==='put').at(-1)?.config.headers.get('If-Match')).toBe('"AAAAAAAAAAI="');
});
it('asks before deactivation, retains record/history and refreshes reports',async()=>{
  await budgetApi.create(scope,space,input(),'dddddddd-dddd-4ddd-8ddd-000000000999');await ready();await userEvent.press(await screen.findByRole('button',{name:/^Pasifleştir ·/}));await screen.findByText(c().confirmNote);
  expect(budgetCalls.filter(x=>x.config.method==='delete')).toHaveLength(0);await userEvent.press(screen.getByRole('button',{name:c().deactivate}));await screen.findByText(c().removed);expect(budgets.get(space.id)).toHaveLength(1);expect(budgets.get(space.id)![0].isActive).toBe(false);
  await userEvent.press(screen.getByRole('radio',{name:c().all}));await userEvent.press(await screen.findByRole('button',{name:/^Değişiklik geçmişi ·/}));expect(await screen.findByText(/Revizyon 2 · Pasifleştirildi/)).toBeTruthy();expect(screen.queryByText(/SpaceId/)).toBeNull();
});
it('preserves a general budget without turning it into a category budget',async()=>{
  await budgetApi.create(scope,space,{...input(),categoryId:null},'dddddddd-dddd-4ddd-8ddd-000000000999');await ready();await userEvent.press(await screen.findByRole('button',{name:/^Bütçeyi düzenle ·/}));await screen.findByLabelText(c().amount);expect(screen.queryByRole('radio',{name:'Market'})).toBeNull();
  await userEvent.clear(screen.getByLabelText(c().amount));await userEvent.type(screen.getByLabelText(c().amount),'200,00');await userEvent.press(screen.getByRole('button',{name:c().save}));await screen.findByText(c().saved);expect(budgetCalls.filter(x=>x.config.method==='put').at(-1)?.body.categoryId).toBeNull();
});
it('takes a synchronous submit lock and ignores a late result after scope change',async()=>{
  await ready();await open();await fill();let release!:()=>void;const gate=new Promise<void>(r=>{release=r;});budgetBehavior.delay=()=>gate;
  await act(async()=>{fireEvent.press(screen.getByRole('button',{name:c().save}));fireEvent.press(screen.getByRole('button',{name:c().save}));});await waitFor(()=>expect(posts()).toHaveLength(1));
  await act(async()=>{selectFinance(testUser.id,testSystem.session.epoch(),houseId);});budgetBehavior.delay=null;await act(async()=>{release();});await waitFor(()=>expect(screen.queryByLabelText(c().amount)).toBeNull());expect(screen.queryByText(c().saved)).toBeNull();expect(posts()).toHaveLength(1);
});
it('clears an open budget form on logout without submitting to another account',async()=>{
  await ready();await open();await fill();await act(async()=>{await anonymous();});await waitFor(()=>expect(screen.queryByLabelText(c().amount)).toBeNull());expect(posts()).toHaveLength(0);expect(useAuthStore.getState().status).toBe('anonymous');
});
it('supports English controls and exact amounts',async()=>{
  jest.mocked(SecureStore.getItemAsync).mockImplementation(async key=>key==='evora.preferences.language.v1'?'en':null);usePreferences.setState({locale:'en',languagePreference:'en'});
  await ready();await open();await fill('12.50');await userEvent.press(screen.getByRole('button',{name:c().save}));await screen.findByText(c().saved);expect(posts()[0].body.amount).toBe('12.50');
});
