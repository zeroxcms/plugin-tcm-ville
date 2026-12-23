export interface PluginEnv extends Env {
  CMS_URL?: string;
  PLUGIN_SECRET?: string;
  TENANT_ENROLL_ORIGINS?: string;
}

export interface ActingUser {
  id: string;
  /** The host's signed proof of who this is; it goes with every call that names them. */
  token?: string;
  email?: string;
  name?: string;
  role?: string;
}

export interface ActionInput extends Record<string, unknown> {
  type: string;
  plot?: number;
  herbId?: string;
  formulaId?: string | null;
  index?: number;
  qty?: number;
  enabled?: boolean;
  plan?: string[];
}
