export interface User {
  id: string;
  name: string;
  role?: 'admin' | 'user';
  password?: string | null;
}

export interface CampaignPause {
  id: string;
  scheduled_date: string; // YYYY-MM-DD
  responsible_id: string;
  is_completed: boolean;
  completed_at: string | null;
  completed_by: string | null;
  created_at: string;
  responsible?: User; // joined relation
  completer?: User; // joined relation
}
