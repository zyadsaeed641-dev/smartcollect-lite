// Application types mirror the existing migrations; writes omit immutable audit fields.
type Table<Row, Insert = never, Update = never> = {
  Row: Row;
  Insert: Insert;
  Update: Update;
  Relationships: [];
};
export type Company = {
  id: string;
  name: string;
  owner_user_id: string;
  default_currency: string;
  created_at: string;
  updated_at: string;
};
export type Client = {
  id: string;
  company_id: string;
  name: string;
  billing_email: string | null;
  external_reference: string | null;
  archived_at: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
};
export type InvoiceStatus = "draft" | "sent" | "paid" | "void";
export type Invoice = {
  creation_request_id: string | null;
  creation_request_fingerprint: string | null;
  id: string;
  company_id: string;
  client_id: string;
  invoice_number: string;
  description: string;
  status: InvoiceStatus;
  currency: string;
  total_amount_minor: number;
  paid_amount_minor: number;
  issued_on: string;
  due_on: string;
  paid_at: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
};
export type InvoicePayment = {
  id: string;
  invoice_id: string;
  company_id: string;
  amount_minor: number;
  paid_after_minor: number;
  payment_date: string;
  recorded_at: string;
  recorded_by: string;
};
export type FollowUp = {
  id: string;
  company_id: string;
  invoice_id: string;
  channel: "email" | "phone" | "manual";
  outcome: "logged" | "sent" | "failed";
  note: string;
  subject: string | null;
  request_id: string | null;
  occurred_at: string;
  recorded_at: string;
  recorded_by: string | null;
};
export type ClientInput = Pick<
  Client,
  "name" | "billing_email" | "external_reference"
>;
export type InvoiceInput = Pick<
  Invoice,
  | "client_id"
  | "invoice_number"
  | "description"
  | "status"
  | "currency"
  | "total_amount_minor"
  | "paid_amount_minor"
  | "issued_on"
  | "due_on"
  | "paid_at"
>;
export type Database = {
  public: {
    Tables: {
      companies: Table<Company>;
      company_memberships: Table<{
        id: string;
        company_id: string;
        user_id: string;
        created_at: string;
      }>;
      clients: Table<Client, ClientInput & { company_id: string }, ClientInput>;
      invoices: Table<
        Invoice,
        InvoiceInput & { company_id: string },
        Partial<InvoiceInput>
      >;
      invoice_payments: Table<InvoicePayment>;
      follow_up_history: Table<FollowUp>;
    };
    Views: Record<string, never>;
    Functions: {
      record_invoice_payment: {
        Args: { p_request: string; p_company: string; p_invoice: string; p_version: string; p_amount: number; p_date: string };
        Returns: string;
      };
      reserve_reminder_attempt: { Args: { p_company: string }; Returns: boolean };
      reserve_free_inference: { Args: { p_company: string }; Returns: boolean };
      record_manual_follow_up: {
        Args: { p_request_id: string; p_invoice_id: string; p_invoice_version: string; p_subject: string; p_body: string; p_channel: "email" | "manual"; p_confirmed: boolean };
        Returns: FollowUp[];
      };
      create_invoice_with_client: {
        Args: {
          p_request_id: string;
          p_invoice: Record<string, string | number | null>;
          p_new_client?: ClientInput | null;
          p_auto_number?: boolean;
        };
        Returns: { id: string; invoice_number: string }[];
      };
      create_company: {
        Args: { p_name: string; p_default_currency?: string };
        Returns: string;
      };
    };
    Enums: { invoice_status: InvoiceStatus };
    CompositeTypes: Record<string, never>;
  };
};
