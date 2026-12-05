import { randomUUID } from 'expo-crypto';
import { createFinanceRecordsApi } from '../src/finance/records-api';
import { authenticated, testSystem, testUser } from './auth-fixture';
import { financeCategoryId } from './finance-fixture';
import { recordBehavior, recordCalls } from './finance-records-fixture';
import type { FinanceScope, Space } from '../src/finance/types';
import type { ExpenseInput, IncomeInput } from '../src/finance/record-types';
import { useAuthStore } from '../src/auth/store';
jest.mock('expo-crypto',()=>{let n=0; return {randomUUID:()=>`dddddddd-dddd-4ddd-8ddd-${String(++n).padStart(12,'0')}`};});
const scope: FinanceScope={kind:'Personal',userId:testUser.id};
const api=()=>createFinanceRecordsApi(testSystem.http,testSystem.session.epoch);
const expense: ExpenseInput={amount:'20.00',currencyCode:'TRY',categoryId:financeCategoryId,occurredOn:'2026-12-31',kind:'Purchase',refundOfExpenseId:null,status:'Posted',description:null};
const income: IncomeInput={amount:'100.00',currencyCode:'TRY',receivedOn:'2026-12-31',status:'Posted',sourceLabel:'Maaş'};
let space: Space;
beforeEach(async()=>{await authenticated(); space=await api().setup(scope,'TRY','Europe/Istanbul');});
it('creates a Personal expense with exact fields and one idempotency key',async()=>{
  const id=randomUUID(); const first=await api().create(scope,space,'expenses',expense,id); const second=await api().create(scope,space,'expenses',expense,id);
  expect(first.id).toBe(second.id); expect(first.amount).toBe('20.00'); expect(recordCalls.at(-1)?.body).toEqual({...expense,clientRequestId:id});
  expect((await api().list(scope,space,'expenses',{fromDate:'2026-12-01',toDateExclusive:'2027-01-01'},1)).totalCount).toBe(1);
});
it('does not reuse an idempotency key for changed content',async()=>{
  const id=randomUUID(); await api().create(scope,space,'expenses',expense,id);
  await expect(api().create(scope,space,'expenses',{...expense,amount:'21.00'},id)).rejects.toMatchObject({status:409});
});
it('recovers an unknown create outcome by retrying the identical operation',async()=>{
  const id=randomUUID(); recordBehavior.unknownAfterCommit=true;
  await expect(api().create(scope,space,'expenses',expense,id)).rejects.toBeTruthy();
  const row=await api().create(scope,space,'expenses',expense,id); expect(row.amount).toBe('20.00');
  expect((await api().list(scope,space,'expenses',{fromDate:'2026-12-01',toDateExclusive:'2027-01-01'},1)).totalCount).toBe(1);
});
it('sends only sourceLabel for income and quotes If-Match on update',async()=>{
  const row=await api().create(scope,space,'incomes',income,randomUUID());
  const result=await api().update(scope,space,'incomes',row.id,{...income,amount:'150.00'},row.concurrencyToken);
  expect(result.amount).toBe('150.00'); expect(recordCalls.at(-1)?.config.headers.get('If-Match')).toBe('"AAAAAAAAAAE="');
  expect(recordCalls.at(-1)?.body).not.toHaveProperty('categoryId'); expect(recordCalls.at(-1)?.body).not.toHaveProperty('description');
});
it('updates an expense and rejects a stale rowversion',async()=>{
  const row=await api().create(scope,space,'expenses',expense,randomUUID());
  await api().update(scope,space,'expenses',row.id,{...expense,amount:'30.00'},row.concurrencyToken);
  await expect(api().update(scope,space,'expenses',row.id,expense,row.concurrencyToken)).rejects.toMatchObject({status:409});
});
it('isolates Shared and Personal paths, categories and amounts',async()=>{
  const shared: FinanceScope={kind:'Household',householdId:'11111111-1111-4111-8111-111111111111'};
  const sharedSpace=await api().setup(shared,'TRY','Europe/Istanbul');
  await api().create(shared,sharedSpace,'expenses',expense,randomUUID());
  expect((await api().list(scope,space,'expenses',{fromDate:'2026-12-01',toDateExclusive:'2027-01-01'},1)).totalCount).toBe(0);
  expect((await api().categories(shared,sharedSpace))[0].spaceId).toBe(sharedSpace.id);
  await expect(api().detail(scope,space,'expenses','eeeeeeee-eeee-4eee-8eee-000000000001')).rejects.toMatchObject({status:404});
});
it.each([403,404,409,500])('finance %s never closes authentication',async status=>{
  recordBehavior.status=status; await expect(api().create(scope,space,'incomes',income,randomUUID())).rejects.toMatchObject({status});
  expect(useAuthStore.getState().status).toBe('authenticated');
});
it('rejects stale generation responses and currency/space spoof responses',async()=>{
  let epoch=1; recordBehavior.delay=async()=>{epoch=2;};
  await expect(createFinanceRecordsApi(testSystem.http,()=>epoch).create(scope,space,'expenses',expense,randomUUID())).rejects.toMatchObject({stale:true});
  recordBehavior.delay=null;
  await expect(api().detail(scope,{...space,currencyCode:'EUR'},'expenses','eeeeeeee-eeee-4eee-8eee-000000000001')).rejects.toMatchObject({status:502});
});
it('paginates 21 records without computing totals from page one',async()=>{
  for(let i=0;i<21;i++) await api().create(scope,space,'incomes',income,randomUUID());
  const range={fromDate:'2026-12-01',toDateExclusive:'2027-01-01'};
  const first=await api().list(scope,space,'incomes',range,1); const next=await api().list(scope,space,'incomes',range,2);
  expect(first.items).toHaveLength(20); expect(first.totalCount).toBe(21); expect(next.items).toHaveLength(1); expect(new Set([...first.items,...next.items].map(r=>r.id)).size).toBe(21);
});
it('preserves DateOnly and half-open year boundaries',async()=>{
  await api().create(scope,space,'incomes',income,randomUUID()); await api().create(scope,space,'incomes',{...income,receivedOn:'2027-01-01'},randomUUID());
  const result=await api().list(scope,space,'incomes',{fromDate:'2026-12-01',toDateExclusive:'2027-01-01'},1); expect(result.totalCount).toBe(1);
});
