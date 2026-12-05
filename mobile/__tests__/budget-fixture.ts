import { AxiosError, type InternalAxiosRequestConfig } from 'axios';
import type { Space } from '../src/finance/types';
import type { Budget, BudgetComparison, BudgetHistory } from '../src/finance/budget-types';
export const budgetBehavior = { status: 200, unknownAfterCommit: false, unauthorizedOnce: false, delay: null as null | (() => Promise<void>),
  override: null as null | ((data: unknown) => unknown), archived: false };
export const budgetCalls: { config: InternalAxiosRequestConfig; body: Record<string, unknown> }[] = [];
export const budgets = new Map<string, Budget[]>(); const revisions = new Map<string, BudgetHistory[]>();
const requests = new Map<string, { body: string; record: Budget }>(); let seq = 0;
export function resetBudgets() { budgetBehavior.status=200; budgetBehavior.unknownAfterCommit=false; budgetBehavior.unauthorizedOnce=false; budgetBehavior.delay=null; budgetBehavior.override=null; budgetBehavior.archived=false; budgetCalls.length=0; budgets.clear(); revisions.clear(); requests.clear(); seq=0; }
export const budgetRoute = (url: string) => /\/budgets(?:\/|$)/.test(url) || url.endsWith('/reports/budget-comparison');
export function fixtureComparison(row: Budget): BudgetComparison {
  return { id: row.id, categoryId: row.categoryId, categoryCode: row.categoryId ? 'GROCERIES' : null, categoryName: null,
    periodStart: row.periodStart, periodEndExclusive: row.periodEndExclusive, comparisonFromDate: row.periodStart, comparisonToDateExclusive: row.periodEndExclusive,
    isPartialPeriod: false, amount: row.amount, spent: '0.00', remaining: row.amount, overBudget: '0.00', percentage: /[1-9]/.test(row.amount) ? '0.00' : null };
}
function audit(row: Budget, action: BudgetHistory['action'], before: Budget | null, user: string) {
  const json = (r: Budget) => JSON.stringify({SpaceId:r.spaceId,CurrencyCode:r.currencyCode,Amount:r.amount,PeriodStart:r.periodStart,PeriodEndExclusive:r.periodEndExclusive,IsActive:r.isActive});
  const items=revisions.get(row.id)??[]; items.unshift({id:`cccccccc-cccc-4ccc-8ccc-${String(++seq).padStart(12,'0')}`,entityId:row.id,entityType:'Budget',revision:row.revision,actorUserId:user,
    action,atUtc:'2026-12-05T12:00:00Z',correlationId:'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',beforeJson:before?json(before):null,afterJson:json(row)}); revisions.set(row.id,items);
}
export async function budgetResponse(config: InternalAxiosRequestConfig, space: Space, user: string) {
  const body=typeof config.data==='string'?JSON.parse(config.data):config.data??{}; budgetCalls.push({config,body});
  if(budgetBehavior.delay)await budgetBehavior.delay();
  const result=(status:number,data:unknown)=>{const response={config,status,data:budgetBehavior.override?.(data)??data,statusText:'',headers:{}};if(status>=400&&!config.validateStatus?.(status))throw new AxiosError('Synthetic budget failure','ERR_BAD_RESPONSE',config,undefined,response);return response;};
  if(budgetBehavior.unauthorizedOnce){budgetBehavior.unauthorizedOnce=false;return result(401,{});}
  if(budgetBehavior.status!==200)return result(budgetBehavior.status,{code:budgetBehavior.status===409?'finance.conflict':'finance.invalid_input'});
  const rows=budgets.get(space.id)??[]; budgets.set(space.id,rows); const url=config.url!,method=config.method??'get';
  if(url.endsWith('/reports/budget-comparison'))return result(200,{meta:{spaceId:space.id,userId:space.userId,householdId:space.householdId,scopeKind:space.householdId?'Household':'Personal',currencyCode:space.currencyCode,...config.params},data:rows.filter(r=>r.isActive&&r.periodStart<config.params.toDateExclusive&&r.periodEndExclusive>config.params.fromDate).map(fixtureComparison)});
  if(url.endsWith('/budgets')) {
    if(method==='get'){const page=config.params.page,size=config.params.pageSize;const filtered=rows.filter(r=>r.periodStart>=config.params.fromDate&&r.periodStart<config.params.toDateExclusive&&(config.params.includeInactive||r.isActive));return result(200,{items:filtered.slice((page-1)*size,page*size),page,pageSize:size,totalCount:filtered.length});}
    const {clientRequestId,...input}=body;const key=space.id+':'+user+':'+clientRequestId, previous=requests.get(key);
    if(previous)return previous.body===JSON.stringify(input)?result(201,previous.record):result(409,{code:'finance.request_reused'});
    if(input.isActive&&rows.some(r=>r.isActive&&r.periodStart===input.periodStart&&r.categoryId===input.categoryId))return result(409,{code:'finance.conflict'});
    const row={...input,id:`bbbbbbbb-bbbb-4bbb-8bbb-${String(++seq).padStart(12,'0')}`,spaceId:space.id,createdByUserId:user,createdAtUtc:'2026-12-05T12:00:00Z',updatedAtUtc:'2026-12-05T12:00:00Z',revision:1,concurrencyToken:'AAAAAAAAAAE='} as Budget;
    rows.push(row);requests.set(key,{body:JSON.stringify(input),record:row});audit(row,'Created',null,user);
    if(budgetBehavior.unknownAfterCommit){budgetBehavior.unknownAfterCommit=false;throw new AxiosError('Synthetic timeout','ECONNABORTED',config);}
    return result(201,row);
  }
  const id=url.endsWith('/history')?url.split('/').at(-2)!:url.split('/').at(-1)!;const row=rows.find(r=>r.id===id);
  if(!row)return result(404,{code:'finance.notfound'});
  if(url.endsWith('/history')){const page=config.params.page,size=config.params.pageSize,items=revisions.get(id)??[];return result(200,{items:items.slice((page-1)*size,page*size),page,pageSize:size,totalCount:items.length});}
  if(method==='get')return result(200,row);
  if(config.headers.get('If-Match')!=='"'+row.concurrencyToken+'"')return result(409,{code:'finance.conflict'});
  if(method==='put'&&body.isActive&&rows.some(r=>r.id!==row.id&&r.isActive&&r.periodStart===body.periodStart&&r.categoryId===body.categoryId))return result(409,{code:'finance.conflict'});
  const before={...row};if(method==='delete')row.isActive=false;else Object.assign(row,body);
  row.revision++;row.concurrencyToken=Buffer.from([0,0,0,0,0,0,0,row.revision]).toString('base64');audit(row,method==='delete'?'VoidedOrArchived':'Updated',before,user);
  return result(method==='delete'?204:200,method==='delete'?undefined:row);
}
