import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddSoftDeleteToCatalogs1796227200000 implements MigrationInterface {
  name = 'AddSoftDeleteToCatalogs1796227200000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('ALTER TABLE "department" ADD "deletedAt" timestamptz');
    await queryRunner.query('ALTER TABLE "support_team" ADD "deletedAt" timestamptz');
    await queryRunner.query('ALTER TABLE "sla_policy" ADD "deletedAt" timestamptz');
    await queryRunner.query('ALTER TABLE "ticket_category" ADD "deletedAt" timestamptz');
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('ALTER TABLE "ticket_category" DROP COLUMN "deletedAt"');
    await queryRunner.query('ALTER TABLE "sla_policy" DROP COLUMN "deletedAt"');
    await queryRunner.query('ALTER TABLE "support_team" DROP COLUMN "deletedAt"');
    await queryRunner.query('ALTER TABLE "department" DROP COLUMN "deletedAt"');
  }
}
