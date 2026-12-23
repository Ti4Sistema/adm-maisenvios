import { Column, CreateDateColumn, Entity, Index, JoinColumn, ManyToOne, PrimaryGeneratedColumn } from 'typeorm';
import type { Expected } from './expected-prices';
import type { Outcome } from './outcome';
import { PrepostTestRun } from './prepost-test-run.entity';

// Resultado de um cenário num ambiente. Valores em dinheiro ficam em centavos.
@Entity('prepost_test_results')
@Index('idx_prepost_test_results_run', ['runId', 'scenarioKey'])
export class PrepostTestResult {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @ManyToOne(() => PrepostTestRun, (run) => run.results, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'run_id' })
  run: PrepostTestRun;

  @Column('uuid', { name: 'run_id' })
  runId: string;

  @Column('text')
  environment: string;

  @Column('text', { name: 'scenario_key' })
  scenarioKey: string;

  @Column('text', { name: 'group_key' })
  groupKey: string;

  @Column('text', { name: 'profile_key' })
  profileKey: string;

  // Login da conta de teste que fez a chamada.
  @Column('text')
  actor: string;

  @Column('text', { name: 'customer_id', nullable: true })
  customerId: string | null;

  @Column('text')
  description: string;

  @Column('jsonb')
  input: Record<string, unknown>;

  @Column('jsonb', { nullable: true })
  request: unknown;

  @Column('jsonb', { nullable: true })
  response: unknown;

  // Preço cotado.
  @Column('integer', { name: 'price_cents', nullable: true })
  priceCents: number | null;

  @Column('integer', { name: 'deadline_days', nullable: true })
  deadlineDays: number | null;

  @Column('boolean', { nullable: true })
  available: boolean | null;

  // Preço gravado na pré-postagem (criação e roteiro manual).
  @Column('integer', { name: 'recorded_cents', nullable: true })
  recordedCents: number | null;

  @Column('text', { nullable: true })
  tag: string | null;

  @Column('text', { name: 'prepost_id', nullable: true })
  prepostId: string | null;

  // Referência em vigor no momento da execução (expected-prices.ts).
  @Column('jsonb', { nullable: true })
  expected: Expected | null;

  // O que foi comparado com a referência, no formato dela.
  @Column('jsonb', { nullable: true })
  observed: Expected | null;

  @Column('text')
  outcome: Outcome;

  @Column('text', { nullable: true })
  message: string | null;

  @Column('integer', { name: 'duration_ms', default: 0 })
  durationMs: number;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;
}
