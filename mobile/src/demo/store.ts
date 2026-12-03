import { create } from 'zustand';
import { copy } from '../i18n';
import { createDemoFixtures } from './fixtures';
import type { DemoTaskInput } from './types';
type Data = ReturnType<typeof createDemoFixtures>;
type DemoState = Data & {
  sequence: number; notice: string | null;
  notificationPreferences: { tasks: boolean; shopping: boolean; quiet: boolean };
  setNotificationPreference: (key: 'tasks' | 'shopping' | 'quiet', value: boolean) => void;
  setNotice: (notice: string | null) => void;
  setupHousehold: (name: string, solo: boolean) => void;
  addList: (name: string) => string; deleteList: (id: string) => void;
  addItem: (listId: string, name: string, quantity: string) => void;
  toggleItem: (listId: string, itemId: string) => void;
  toggleTask: (id: string) => void; saveTask: (task: DemoTaskInput, id?: string) => void;
  deleteTask: (id: string) => void; reset: () => void;
};
// UI prototype only: no persistence, HTTP, identity, or notification side effects.
export const useDemoStore = create<DemoState>((set, get) => ({
  ...createDemoFixtures(), sequence: 1, notice: null, notificationPreferences: { tasks: false, shopping: false, quiet: false },
  setNotificationPreference: (key, value) => set(state => ({ notificationPreferences: { ...state.notificationPreferences, [key]: value }, notice: copy.notificationsNote })),
  setNotice: (notice) => set({ notice }),
  setupHousehold: (householdName, solo) => set(state => ({ householdName, members: solo ? createDemoFixtures().members.slice(0, 1) : createDemoFixtures().members, tasks: solo ? state.tasks.map(task => ({ ...task, assigneeId: 'defne' })) : state.tasks, notice: copy.householdApplied })),
  addList: (name) => {
    const id = `demo-list-${get().sequence}`;
    set(state => ({ sequence: state.sequence + 1, lists: [...state.lists, { source: 'DEMO', id, name, category: 'DEMO', items: [] }], notice: copy.listCreated }));
    return id;
  },
  deleteList: (id) => set(state => ({ lists: state.lists.filter(list => list.id !== id), notice: copy.listDeleted })),
  addItem: (listId, name, quantity) => set(state => ({
    sequence: state.sequence + 1,
    lists: state.lists.map(list => list.id === listId ? { ...list, items: [...list.items, { source: 'DEMO', id: `demo-item-${state.sequence}`, name, quantity, checked: false }] } : list), notice: copy.itemAdded,
  })),
  toggleItem: (listId, itemId) => set(state => ({ lists: state.lists.map(list => list.id === listId ? { ...list, items: list.items.map(item => item.id === itemId ? { ...item, checked: !item.checked } : item) } : list), notice: copy.itemToggled })),
  toggleTask: (id) => set(state => ({ tasks: state.tasks.map(task => task.id === id ? { ...task, status: task.status === 'done' ? 'pending' : 'done' } : task), notice: copy.taskToggled })),
  saveTask: (task, id) => set(state => ({ tasks: id ? state.tasks.map(current => current.id === id ? { ...current, ...task } : current) : [...state.tasks, { source: 'DEMO', id: `demo-task-${state.sequence}`, ...task }], sequence: state.sequence + 1, notice: copy.taskApplied })),
  deleteTask: (id) => set(state => ({ tasks: state.tasks.filter(task => task.id !== id), notice: copy.taskDeleted })),
  reset: () => set({ ...createDemoFixtures(), sequence: 1, notice: copy.resetApplied, notificationPreferences: { tasks: false, shopping: false, quiet: false } }),
}));
