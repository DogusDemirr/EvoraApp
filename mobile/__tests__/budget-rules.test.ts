import { budgetFormSchema, budgetMoney, budgetMonth, budgetSnapshot, type BudgetInput } from '../src/finance/budget-types';
import { parseMoneyInput } from '../src/finance/record-types';
import type { Space } from '../src/finance/types';
it.each([['0','TRY','tr','0.00'],['0,0','TRY','tr','0.00'],['0.00','USD','en','0.00'],['0','JPY','en','0'],['0,000','KWD','tr','0.000'],['12.3456','CLF','en','12.3456'],['999999999999,99','TRY','tr','999999999999.99'],['0.10','TRY','en','0.10']] as const)('budget exact amount %s %s %s', (v,c,l,r)=>expect(budgetMoney(v,c,l)).toBe(r));
it.each(['-1','NaN','Infinity','1e3','1.000,00','1,000.00','0,000','01','00','1.00','1000000000000','1 000','+0'])('rejects invalid TR budget %s',v=>expect(budgetMoney(v,'TRY','tr')).toBeNull());
it.each(['-1','0,00','1,000','1.000','0.000','0e0'])('rejects invalid EN budget %s',v=>expect(budgetMoney(v,'TRY','en')).toBeNull());
it('does not relax the existing expense/income zero rule',()=>{expect(budgetMoney('0','TRY','en')).toBe('0.00');expect(parseMoneyInput('0','TRY','en')).toBeNull();});
it.each([['2026-12-15','2026-12-01','2027-01-01'],['2028-02-29','2028-02-01','2028-03-01'],['2000-02-29','2000-02-01','2000-03-01'],['2027-01-01','2027-01-01','2027-02-01']] as const)('normalizes %s to DateOnly month', (v,fromDate,toDateExclusive)=>expect(budgetMonth(v)).toEqual({fromDate,toDateExclusive}));
it.each(['2026-02-29','2100-02-29','1999-12-01','9998-12-01','2026-12-01T00:00:00Z',''])('rejects invalid month %s',v=>expect(budgetMonth(v)).toBeNull());
it('requires category for create but preserves a general budget and zero',()=>{
  const input={amount:'0',month:'2026-12-01',categoryId:'',active:true};
  expect(budgetFormSchema('TRY','tr',false).safeParse(input).success).toBe(false);expect(budgetFormSchema('TRY','tr',true).safeParse(input).success).toBe(true);
});
it('extracts only safe budget fields from audit JSON and rejects other spaces',()=>{
  const space={id:'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',currencyCode:'TRY'} as Space;
  const json={SpaceId:space.id,CurrencyCode:'TRY',Amount:'0.00',PeriodStart:'2026-12-01',PeriodEndExclusive:'2027-01-01',IsActive:false,Extra:'not-for-display'};
  expect(budgetSnapshot(JSON.stringify(json),space)).toEqual({amount:'0.00',month:'2026-12',active:false});expect(budgetSnapshot(JSON.stringify({...json,SpaceId:'other'}),space)).toBeNull();expect(budgetSnapshot('invalid',space)).toBeNull();
});
// Kept typed so DTO field additions cannot silently turn this into a loose fixture.
export const budgetInput: BudgetInput={categoryId:'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa4',amount:'100.00',currencyCode:'TRY',periodStart:'2026-12-01',periodEndExclusive:'2027-01-01',isActive:true};
