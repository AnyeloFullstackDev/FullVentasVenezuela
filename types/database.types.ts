export type Profile = {
  id: string;
  email?: string | null;
  full_name?: string | null;
  avatar_url?: string | null;
  role?: 'admin' | 'user';
  created_at?: string;
  updated_at?: string;
};

export type QueueAction = {
  id: string;
  type: string;
  payload: Record<string, any>;
  createdAt: string;
  synced?: boolean;
};

export type AuthCredentials = {
  email: string;
  password: string;
  fullName?: string;
};
