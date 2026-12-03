import type { DemoMember, DemoShoppingList, DemoTask } from './types';
// Fictional design data; never a user record or server response.
export const DEMO_DATE = '2026-11-18';
export const demoMembers: DemoMember[] = [
  { source: 'DEMO', id: 'defne', name: 'Defne', initials: 'D', role: 'owner' },
  { source: 'DEMO', id: 'ege', name: 'Ege', initials: 'E', role: 'member' },
  { source: 'DEMO', id: 'deniz', name: 'Deniz', initials: 'De', role: 'member' },
];
export function createDemoFixtures() {
  const lists: DemoShoppingList[] = [
    { source: 'DEMO', id: 'weekly', name: 'Haftalık alışveriş', category: 'MUTFAK', items: [
      { source: 'DEMO', id: 'milk', name: 'Yulaf sütü', quantity: '1 litre', checked: false },
      { source: 'DEMO', id: 'avocado', name: 'Avokado', quantity: '2 adet', checked: false },
      { source: 'DEMO', id: 'bread', name: 'Ekşi mayalı ekmek', quantity: '1 adet', checked: true },
      { source: 'DEMO', id: 'coffee', name: 'Filtre kahve', quantity: '250 g', checked: false },
    ] },
    { source: 'DEMO', id: 'home', name: 'Evin küçük ihtiyaçları', category: 'EV', items: [
      { source: 'DEMO', id: 'soap', name: 'Sıvı sabun', quantity: '1 şişe', checked: false },
      { source: 'DEMO', id: 'sponge', name: 'Bulaşık süngeri', quantity: '1 paket', checked: false },
    ] },
  ];
  const tasks: DemoTask[] = [
    { source: 'DEMO', id: 'plants', title: 'Bitkilere biraz su', assigneeId: 'defne', dueDate: DEMO_DATE, status: 'pending' },
    { source: 'DEMO', id: 'kitchen', title: 'Mutfağa küçük bir dokunuş', assigneeId: 'ege', dueDate: DEMO_DATE, status: 'pending' },
    { source: 'DEMO', id: 'recycle', title: 'Geri dönüşümü çıkar', assigneeId: 'deniz', dueDate: '2026-11-19', status: 'done' },
  ];
  return { lists, tasks, members: demoMembers.map(member => ({ ...member })), householdName: 'Bizim ev' };
}
