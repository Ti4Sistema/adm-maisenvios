// Espelha o que backend/src/prepost-tests devolve.

export type Expected = number | 'unavailable' | 'error';
export type Outcome = 'pass' | 'fail' | 'no_reference' | 'error';

export interface ScenarioInput {
  service: string;
  route: string;
  weight: number;
  package: string;
  declared: number;
  extras: string;
}

export interface Scenario {
  key: string;
  kind: 'quote' | 'create';
  group: string;
  profile: string;
  actor: string;
  description: string;
  input: ScenarioInput;
  expected: Expected | null;
}

export interface Profile {
  key: string;
  label: string;
  customerName: string;
  description: string;
  setup: string[];
}

export interface Account {
  login: string;
  name: string;
  userType: string;
  profile?: string;
  purpose: string;
}

export interface Address {
  zip: string;
  street: string;
  number: string;
  district: string;
  city: string;
  state: string;
}

export interface Environment {
  key: string;
  name: string;
  url: string;
  allowsCreation: boolean;
}

export interface Catalog {
  environments: Environment[];
  passwordConfigured: boolean;
  // Login que entra no lugar de qapreco.interno (MAISENVIOS_INTERNAL_LOGIN).
  internalLogin: string;
  intervalHours: number;
  userTypes: Record<string, string>;
  accounts: Account[];
  profiles: Profile[];
  outcomes: Record<Outcome, string>;
  configLabels: Record<string, string>;
  services: Record<string, string>;
  routes: Record<string, { label: string; from: Address; to: Address }>;
  packages: Record<string, { label: string; format: string; length: number; width: number; height: number; diameter: number }>;
  extras: Record<string, { label: string; ar: boolean; ownHand: boolean; digital: boolean }>;
  scenarios: Scenario[];
}

export interface ConfigChange {
  environment: string;
  profile: string;
  field: string;
  from: unknown;
  to: unknown;
}

export interface Run {
  id: string;
  kind: 'quote' | 'create' | 'manual';
  environments: string[];
  profiles: string[];
  customerId: string | null;
  customerName: string | null;
  status: 'running' | 'finished' | 'failed' | 'interrupted';
  trigger: 'manual' | 'schedule';
  total: number;
  passed: number;
  failed: number;
  noReference: number;
  errors: number;
  configs: Record<string, Record<string, Record<string, unknown>>> | null;
  configChanges: ConfigChange[] | null;
  message: string | null;
  startedBy: { id: string; name: string } | null;
  startedAt: string;
  finishedAt: string | null;
}

export interface Result {
  id: string;
  environment: string;
  scenarioKey: string;
  groupKey: string;
  profileKey: string;
  actor: string;
  customerId: string | null;
  description: string;
  input: ScenarioInput;
  request: unknown;
  response: unknown;
  priceCents: number | null;
  deadlineDays: number | null;
  available: boolean | null;
  recordedCents: number | null;
  tag: string | null;
  prepostId: string | null;
  expected: Expected | null;
  observed: Expected | null;
  outcome: Outcome;
  message: string | null;
  durationMs: number;
}

export interface RunWithResults extends Run {
  results: Result[];
}

export interface CustomerOption {
  id: string;
  name: string;
  companyName: string;
  document: string;
}
