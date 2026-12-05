import { act, renderHook, waitFor } from '@testing-library/react-native';
import * as SecureStore from 'expo-secure-store';
import { authenticated, testSystem, testUser } from './auth-fixture';
import { houseId } from './household-fixture';
import { selectFinance, useFinanceSelection, useSelectedFinance } from '../src/finance/selection';
beforeEach(async()=>{await authenticated(); useFinanceSelection.setState({user:null,epoch:-1,household:null,revision:0,failed:false}); jest.mocked(SecureStore.getItemAsync).mockReset().mockResolvedValue(null); jest.mocked(SecureStore.setItemAsync).mockReset().mockResolvedValue();});
it('restores only the current account key and never blocks the initial Personal view',async()=>{
  jest.mocked(SecureStore.getItemAsync).mockResolvedValue(JSON.stringify({household:houseId}));
  const h=await renderHook(()=>useSelectedFinance(testUser.id,testSystem.session.epoch()));
  await waitFor(()=>expect(h.result.current.household).toBe(houseId)); expect(SecureStore.getItemAsync).toHaveBeenCalledWith('evora.finance.scope.v1.'+testUser.id);
});
it('does not overwrite an explicit selection with a late preference restore',async()=>{
  let resolve!:(value:string|null)=>void; jest.mocked(SecureStore.getItemAsync).mockImplementation(()=>new Promise(r=>{resolve=r;}));
  const h=await renderHook(()=>useSelectedFinance(testUser.id,testSystem.session.epoch()));
  await act(async()=>{selectFinance(testUser.id,testSystem.session.epoch(),null);resolve(JSON.stringify({household:houseId}));});
  expect(h.result.current.household).toBeNull();
});
it('isolates saved selections from another account and ignores old epochs',async()=>{
  useFinanceSelection.setState({user:'other-user',epoch:testSystem.session.epoch(),household:houseId});
  const h=await renderHook(()=>useSelectedFinance(testUser.id,testSystem.session.epoch())); await waitFor(()=>expect(useFinanceSelection.getState().user).toBe(testUser.id)); expect(h.result.current.household).toBeNull();
  await act(async()=>{selectFinance(testUser.id,testSystem.session.epoch()-1,houseId);}); expect(h.result.current.household).toBeNull();
});
it('a storage failure keeps Personal usable and does not change authentication',async()=>{
  jest.mocked(SecureStore.getItemAsync).mockRejectedValue(new Error('synthetic native failure'));
  const h=await renderHook(()=>useSelectedFinance(testUser.id,testSystem.session.epoch())); await waitFor(()=>expect(h.result.current.failed).toBe(true)); expect(h.result.current.household).toBeNull(); expect(testSystem.session.snapshot().status).toBe('authenticated');
});
