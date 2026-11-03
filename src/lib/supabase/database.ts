// The read/RPC surface used by Phase 5, matching the existing SQL migrations.
// No service-role client and no invoice database integration are introduced.
type Table<Row> = { Row: Row; Insert: never; Update: never; Relationships: [] };
export type Company = {
  id: string;
  name: string;
  owner_user_id: string;
  default_currency: string;
  created_at: string;
  updated_at: string;
};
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
    };
    Views: Record<string, never>;
    Functions: {
      create_company: {
        Args: { p_name: string; p_default_currency?: string };
        Returns: string;
      };
    };
    Enums: Record<string, never>;
    CompositeTypes: Record<string, never>;
  };
};
