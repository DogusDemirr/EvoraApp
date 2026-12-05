import { render, screen } from '@testing-library/react-native';
import { BudgetProgress } from '../src/finance/BudgetProgress';
import { budgetCopy } from '../src/finance/budget-copy';
import type { BudgetComparison } from '../src/finance/budget-types';
import { usePreferences } from '../src/state/preferences';
const value: BudgetComparison={id:'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',categoryId:null,categoryCode:null,categoryName:null,periodStart:'2026-12-01',periodEndExclusive:'2027-01-01',comparisonFromDate:'2026-12-01',comparisonToDateExclusive:'2027-01-01',isPartialPeriod:false,amount:'100.00',spent:'25.00',remaining:'75.00',overBudget:'0.00',percentage:'25.00'};
it.each(['light','dark'] as const)('shows exact values and TalkBack progress in %s',async theme=>{
  usePreferences.setState({theme});await render(<BudgetProgress value={value} currency="TRY" />);
  expect(screen.getByRole('progressbar').props.accessibilityValue).toMatchObject({min:0,max:100,now:25,text:expect.stringContaining('25,00 TRY')});expect(screen.getByText('75,00 TRY')).toBeTruthy();
});
it('bounds over-budget drawing while keeping the exact 250% label',async()=>{
  await render(<BudgetProgress value={{...value,spent:'250.00',remaining:'-150.00',overBudget:'150.00',percentage:'250.00'}} currency="TRY" />);
  expect(screen.getByRole('progressbar').props.accessibilityValue.now).toBe(100);expect(screen.getByRole('progressbar').props.accessibilityValue.text).toContain('250,00%');expect(screen.getByText('−150,00 TRY')).toBeTruthy();
});
it.each(['zero','negative','partial'] as const)('does not invent progress for %s',async kind=>{
  const row=kind==='zero'?{...value,amount:'0.00',percentage:null}:kind==='negative'?{...value,spent:'-20.00',remaining:'120.00',percentage:'-20.00'}:{...value,isPartialPeriod:true,comparisonFromDate:'2026-12-15',percentage:null};
  await render(<BudgetProgress value={row} currency="TRY" />);expect(screen.queryByRole('progressbar')).toBeNull();expect(screen.getByText(kind==='negative'?budgetCopy().negative:budgetCopy().unavailable)).toBeTruthy();
});
it('uses scalable text rather than disabling font scaling',async()=>{
  await render(<BudgetProgress value={value} currency="TRY" />);expect(screen.getByText('75,00 TRY').props.allowFontScaling).not.toBe(false);
});
