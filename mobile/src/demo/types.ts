export type DemoSource = { source: 'DEMO' };
export type DemoMember = DemoSource & { id: string; name: string; initials: string; role: 'owner' | 'member' };
export type DemoShoppingItem = DemoSource & { id: string; name: string; quantity: string; checked: boolean };
export type DemoShoppingList = DemoSource & { id: string; name: string; category: string; items: DemoShoppingItem[] };
export type DemoTask = DemoSource & { id: string; title: string; assigneeId: string; dueDate: string; status: 'pending' | 'done' };
export type DemoTaskInput = Pick<DemoTask, 'title' | 'assigneeId' | 'dueDate' | 'status'>;
