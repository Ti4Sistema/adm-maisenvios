import {
  Check,
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  OneToMany,
  PrimaryGeneratedColumn,
} from 'typeorm';
import { Administrator } from '../administrators/administrator.entity';
import type { ConfigChange, CustomerConfig } from './customer-config';
import { PrepostTestResult } from './prepost-test-result.entity';

export type RunKind = 'quote' | 'create' | 'manual';
export type RunStatus = 'running' | 'finished' | 'failed' | 'interrupted';
export type RunTrigger = 'manual' | 'schedule';

// Uma execução dos testes. É histórico: não passa pela auditoria campo a campo
// (o início fica registrado como evento) e não é editada depois de terminar.
@Entity('prepost_test_runs')
@Check('chk_prepost_test_runs_kind', "kind IN ('quote', 'create', 'manual')")
@Check('chk_prepost_test_runs_status', "status IN ('running', 'finished', 'failed', 'interrupted')")
export class PrepostTestRun {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column('text')
  kind: RunKind;

  @Column('text', { array: true })
  environments: string[];

  // Perfis escolhidos; vazio quer dizer todos.
  @Column('text', { array: true, default: () => "'{}'" })
  profiles: string[];

  // Cliente real simulado (só cotação).
  @Column('text', { name: 'customer_id', nullable: true })
  customerId: string | null;

  @Column('text', { name: 'customer_name', nullable: true })
  customerName: string | null;

  @Index('idx_prepost_test_runs_status')
  @Column('text', { default: 'running' })
  status: RunStatus;

  @Column('text', { default: 'manual' })
  trigger: RunTrigger;

  @Column('integer', { default: 0 })
  total: number;

  @Column('integer', { default: 0 })
  passed: number;

  @Column('integer', { default: 0 })
  failed: number;

  @Column('integer', { name: 'no_reference', default: 0 })
  noReference: number;

  @Column('integer', { default: 0 })
  errors: number;

  // Configuração de cada cliente de teste no início: { ambiente: { perfil: config } }.
  @Column('jsonb', { nullable: true })
  configs: Record<string, Record<string, CustomerConfig | { error: string }>> | null;

  @Column('jsonb', { name: 'config_changes', nullable: true })
  configChanges: ConfigChange[] | null;

  @Column('text', { nullable: true })
  message: string | null;

  @ManyToOne(() => Administrator, { nullable: true, onDelete: 'SET NULL' })
  @JoinColumn({ name: 'started_by_id' })
  startedBy: Administrator | null;

  @Column('uuid', { name: 'started_by_id', nullable: true })
  startedById: string | null;

  @Index('idx_prepost_test_runs_started_at')
  @CreateDateColumn({ name: 'started_at', type: 'timestamptz' })
  startedAt: Date;

  @Column('timestamptz', { name: 'finished_at', nullable: true })
  finishedAt: Date | null;

  @OneToMany(() => PrepostTestResult, (result) => result.run)
  results: PrepostTestResult[];
}
