export type User = { id: string; name: string; role: "CUSTOMER" | "AGENT" | "ADMIN"; email?: string };
export type TicketMessage = { id: string; body: string; internal: boolean; author: { name: string }; createdAt?: string };
export type Ticket = {
  id: string; subject: string; status: string; priority: string; category: string;
  assigneeId: string | null; assignee?: { name: string };
  customer?: { name: string; email?: string };
  createdAt?: string; updatedAt?: string;
  attachments: { id: string; name: string; mime?: string }[];
  tags?: { tag: { id: string; name: string } }[];
  activities?: { id: string; type: string; detail: string; createdAt: string; actor: { name: string; role: string } }[];
  messages: TicketMessage[];
};
export type TicketListResponse = { items: Ticket[]; pages: number; total?: number };
