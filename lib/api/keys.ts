export const qk = {
  myTrips: ['trips'] as const,
  trip: (id: string) => ['trip', id] as const,
  members: (id: string) => ['members', id] as const,
  stops: (id: string) => ['stops', id] as const,
  expenses: (id: string) => ['expenses', id] as const,
  activity: (id: string) => ['activity', id] as const,
  budgets: (id: string) => ['budgets', id] as const,
  payments: (id: string) => ['payments', id] as const,
};
