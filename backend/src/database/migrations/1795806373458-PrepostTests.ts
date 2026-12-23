import { MigrationInterface, QueryRunner } from "typeorm";

// Histórico dos testes de pré-postagem: cada execução e o resultado de cada
// cenário em cada ambiente da Mais Envios.
export class PrepostTests1795806373458 implements MigrationInterface {
    name = 'PrepostTests1795806373458'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`CREATE TABLE "prepost_test_results" ("id" uuid NOT NULL DEFAULT gen_random_uuid(), "run_id" uuid NOT NULL, "environment" text NOT NULL, "scenario_key" text NOT NULL, "group_key" text NOT NULL, "profile_key" text NOT NULL, "actor" text NOT NULL, "customer_id" text, "description" text NOT NULL, "input" jsonb NOT NULL, "request" jsonb, "response" jsonb, "price_cents" integer, "deadline_days" integer, "available" boolean, "recorded_cents" integer, "tag" text, "prepost_id" text, "expected" jsonb, "observed" jsonb, "outcome" text NOT NULL, "message" text, "duration_ms" integer NOT NULL DEFAULT '0', "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "PK_28ee91067ef13e2d12c2c073466" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE INDEX "idx_prepost_test_results_run" ON "prepost_test_results" ("run_id", "scenario_key") `);
        await queryRunner.query(`CREATE TABLE "prepost_test_runs" ("id" uuid NOT NULL DEFAULT gen_random_uuid(), "kind" text NOT NULL, "environments" text array NOT NULL, "profiles" text array NOT NULL DEFAULT '{}', "customer_id" text, "customer_name" text, "status" text NOT NULL DEFAULT 'running', "trigger" text NOT NULL DEFAULT 'manual', "total" integer NOT NULL DEFAULT '0', "passed" integer NOT NULL DEFAULT '0', "failed" integer NOT NULL DEFAULT '0', "no_reference" integer NOT NULL DEFAULT '0', "errors" integer NOT NULL DEFAULT '0', "configs" jsonb, "config_changes" jsonb, "message" text, "started_by_id" uuid, "started_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "finished_at" TIMESTAMP WITH TIME ZONE, CONSTRAINT "chk_prepost_test_runs_status" CHECK (status IN ('running', 'finished', 'failed', 'interrupted')), CONSTRAINT "chk_prepost_test_runs_kind" CHECK (kind IN ('quote', 'create', 'manual')), CONSTRAINT "PK_18b16402a193475c63c2321a6e4" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE INDEX "idx_prepost_test_runs_status" ON "prepost_test_runs" ("status") `);
        await queryRunner.query(`CREATE INDEX "idx_prepost_test_runs_started_at" ON "prepost_test_runs" ("started_at") `);
        await queryRunner.query(`ALTER TABLE "prepost_test_results" ADD CONSTRAINT "FK_0ca0b33d84058ae206430153521" FOREIGN KEY ("run_id") REFERENCES "prepost_test_runs"("id") ON DELETE CASCADE ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "prepost_test_runs" ADD CONSTRAINT "FK_28a2a294f0951015f8f4b0cd12a" FOREIGN KEY ("started_by_id") REFERENCES "administrators"("id") ON DELETE SET NULL ON UPDATE NO ACTION`);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "prepost_test_runs" DROP CONSTRAINT "FK_28a2a294f0951015f8f4b0cd12a"`);
        await queryRunner.query(`ALTER TABLE "prepost_test_results" DROP CONSTRAINT "FK_0ca0b33d84058ae206430153521"`);
        await queryRunner.query(`DROP INDEX "public"."idx_prepost_test_runs_started_at"`);
        await queryRunner.query(`DROP INDEX "public"."idx_prepost_test_runs_status"`);
        await queryRunner.query(`DROP TABLE "prepost_test_runs"`);
        await queryRunner.query(`DROP INDEX "public"."idx_prepost_test_results_run"`);
        await queryRunner.query(`DROP TABLE "prepost_test_results"`);
    }

}
