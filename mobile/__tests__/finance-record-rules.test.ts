import { dateValid } from '../src/finance/format';
import { editableRecord, formSchema, parseMoneyInput, type Currency, type Expense } from '../src/finance/record-types';
it.each([
  ['20,00','TRY','tr','20.00'], ['1250,5','TRY','tr','1250.50'], ['0,1','TRY','tr','0.10'],
  ['20.00','TRY','en','20.00'], ['999999999999.99','USD','en','999999999999.99'],
  ['20','JPY','tr','20'], ['0.001','KWD','en','0.001'], ['12,3456','CLF','tr','12.3456'],
  ['0.1','USD','en','0.10'], ['0.2','USD','en','0.20'],
] as const)('parses %s %s %s exactly', (value,currency,locale,expected)=>expect(parseMoneyInput(value,currency,locale)).toBe(expected));
it.each(['1.000','1,000.00','1.000,00','1 000','1e3','NaN','Infinity','-20','0','0,00','','01','1,001','1000000000000','1,2,3','+1'])('rejects ambiguous/invalid Turkish amount %s',value=>expect(parseMoneyInput(value,'TRY','tr')).toBeNull());
it.each(['1,000','1.000','1,000.00','1.000,00','1.001','0.00001','0.00'])('rejects ambiguous/invalid English amount %s',value=>expect(parseMoneyInput(value,'TRY','en')).toBeNull());
it.each([['JPY','1.1'],['KWD','1.0001'],['CLF','1.00001']] as [Currency,string][])('enforces %s minor units', (currency,value)=>expect(parseMoneyInput(value,currency,'en')).toBeNull());
it.each([['2026-12-31',true],['2027-01-01',true],['2028-02-29',true],['2026-02-29',false],['1999-12-31',false],['9999-01-01',false],['2026-12-01T00:00:00Z',false]] as const)('validates DateOnly %s', (value,valid)=>expect(dateValid(value)).toBe(valid));
it('requires a real category UUID only for an expense and bounds the source label',()=>{
  const values={amount:'20,00',date:'2026-12-31',categoryId:'',note:'Maaş'};
  expect(formSchema('TRY','tr',true).safeParse(values).success).toBe(false);
  expect(formSchema('TRY','tr',false).safeParse(values).success).toBe(true);
  expect(formSchema('TRY','tr',false).safeParse({...values,note:'x'.repeat(161)}).success).toBe(false);
  expect(formSchema('TRY','tr',false).safeParse({...values,note:'source\u0000'}).success).toBe(false);
});
it('limits editing to posted Purchase records owned by creator or Owner',()=>{
  const row={status:'Posted',kind:'Purchase',createdByUserId:'A'} as Expense;
  expect(editableRecord(row,'A',false)).toBe(true); expect(editableRecord(row,'B',false)).toBe(false); expect(editableRecord(row,'B',true)).toBe(true);
  expect(editableRecord({...row,status:'Voided'},'A',true)).toBe(false); expect(editableRecord({...row,kind:'Refund'},'A',true)).toBe(false);
});
