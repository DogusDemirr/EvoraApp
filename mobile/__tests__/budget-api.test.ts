import { randomUUID } from 'expo-crypto';
import { createBudgetApi } from '../src/finance/budget-api';
import { authenticated, requests, testSystem, testUser } from './auth-fixture';
import { personalSpaceId, sharedSpaceId } from './finance-fixture';
import { budgetBehavior, budgetCalls, budgets } from './budget-fixture';
import type { BudgetInput } from '../src/finance/budget-types';
import type { FinanceScope, Space } from '../src/finance/types';
jest.mock('expo-crypto',()=>{let n=0;return {randomUUID:()=>`dddddddd-dddd-4ddd-8ddd-${String(++n).padStart(12,'0')}`};});
const scope: FinanceScope={kind:'Personal',userId:testUser.id};
const space: Space={id:personalSpaceId,userId:testUser.id,householdId:null,currencyCode:'TRY',reportTimeZone:'Europe/Istanbul'};
const input: BudgetInput={categoryId:'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa4',amount:'100.00',currencyCode:'TRY',periodStart:'2026-12-01',periodEndExclusive:'2027-01-01',isActive:true};
const range={fromDate:'2026-12-01',toDateExclusive:'2027-01-01'};
const api=()=>createBudgetApi(testSystem.http,testSystem.session.epoch);
beforeEach(authenticated);
it('creates a real DTO, lists/details it and keeps general/category budgets distinct',async()=>{
  const row=await api().create(scope,space,input,randomUUID());await api().create(scope,space,{...input,categoryId:null,amount:'0.00'},randomUUID());
  expect((await api().list(scope,space,range,1,false)).totalCount).toBe(2);expect((await api().detail(scope,space,row.id)).categoryId).toBe(input.categoryId);
  expect((await api().comparison(scope,space,range)).data).toHaveLength(2);expect(budgetCalls[0].body).toMatchObject({...input,clientRequestId:expect.any(String)});
});
it('supports Shared paths and rejects Personal/Shared detail mixing',async()=>{
  const shared: FinanceScope={kind:'Household',householdId:'11111111-1111-4111-8111-111111111111'};
  const other={...space,id:sharedSpaceId,userId:null,householdId:shared.householdId};const row=await api().create(shared,other,input,randomUUID());
  expect(budgetCalls[0].config.url).toBe(`/api/households/${shared.householdId}/finance/budgets`);await expect(api().detail(scope,space,row.id)).rejects.toMatchObject({status:404});
});
it('recovers timeout after commit with one record and the same request/payload',async()=>{
  const id=randomUUID();budgetBehavior.unknownAfterCommit=true;await expect(api().create(scope,space,input,id)).rejects.toBeTruthy();const row=await api().create(scope,space,input,id);
  expect(budgets.get(space.id)).toHaveLength(1);expect((await api().detail(scope,space,row.id)).amount).toBe('100.00');
});
it('preserves request_reused and active duplicate machine codes',async()=>{
  const id=randomUUID();await api().create(scope,space,input,id);
  await expect(api().create(scope,space,{...input,amount:'110.00'},id)).rejects.toMatchObject({status:409,code:'finance.request_reused'});
  await expect(api().create(scope,space,input,randomUUID())).rejects.toMatchObject({status:409,code:'finance.conflict'});
});
it('quotes If-Match and prevents stale overwrite',async()=>{
  const row=await api().create(scope,space,input,randomUUID());const updated=await api().update(scope,space,row.id,{...input,amount:'120.00'},row.concurrencyToken);
  expect(updated.amount).toBe('120.00');expect(budgetCalls.at(-1)?.config.headers.get('If-Match')).toBe('"AAAAAAAAAAE="');
  await expect(api().update(scope,space,row.id,input,row.concurrencyToken)).rejects.toMatchObject({status:409});
});
it('deactivates without deleting, hides inactive comparison and exposes revisions',async()=>{
  const row=await api().create(scope,space,input,randomUUID());await api().deactivate(scope,row.id,row.concurrencyToken);
  expect((await api().list(scope,space,range,1,false)).totalCount).toBe(0);expect((await api().list(scope,space,range,1,true)).totalCount).toBe(1);
  expect((await api().comparison(scope,space,range)).data).toHaveLength(0);const history=await api().history(scope,space,row.id,1);expect(history.totalCount).toBe(2);expect(history.items[0].action).toBe('VoidedOrArchived');
});
it('enforces currency, full month and nonnegative precision before sending HTTP',async()=>{
  await expect(api().create(scope,space,{...input,currencyCode:'EUR'},randomUUID())).rejects.toMatchObject({status:400});
  await expect(api().create(scope,space,{...input,periodStart:'2026-12-02'},randomUUID())).rejects.toMatchObject({status:400});
  await expect(api().create(scope,space,{...input,amount:'-1.00'},randomUUID())).rejects.toMatchObject({status:400});expect(budgetCalls).toHaveLength(0);
});
it.each([403,404,409,500])('budget %s does not logout',async status=>{budgetBehavior.status=status;await expect(api().list(scope,space,range,1,false)).rejects.toMatchObject({status});expect(testSystem.session.snapshot().status).toBe('authenticated');});
it('keeps 401 in the existing refresh/retry pipeline',async()=>{budgetBehavior.unauthorizedOnce=true;await api().list(scope,space,range,1,false);expect(requests.filter(x=>x==='/api/auth/refresh')).toHaveLength(1);expect(budgetCalls).toHaveLength(2);expect(testSystem.session.snapshot().status).toBe('authenticated');});
it('rejects a late session response',async()=>{let epoch=1;budgetBehavior.delay=async()=>{epoch=2;};await expect(createBudgetApi(testSystem.http,()=>epoch).create(scope,space,input,randomUUID())).rejects.toMatchObject({stale:true});});
it.each(['currency','space','numeric'] as const)('fails closed on %s response',async fault=>{
  budgetBehavior.override=data=>({...data as object,...(fault==='currency'?{currencyCode:'EUR'}:fault==='space'?{spaceId:sharedSpaceId}:{amount:100})});
  await expect(api().create(scope,space,input,randomUUID())).rejects.toMatchObject({status:502});
});
it('paginates budget rows without inventing a total budget sum',async()=>{
  for(let i=0;i<21;i++)await api().create(scope,space,{...input,categoryId:`aaaaaaaa-aaaa-4aaa-8aaa-${String(i+100).padStart(12,'0')}`},randomUUID());
  const a=await api().list(scope,space,range,1,false),b=await api().list(scope,space,range,2,false);expect(a.items).toHaveLength(20);expect(b.items).toHaveLength(1);expect(a.totalCount).toBe(21);
});
