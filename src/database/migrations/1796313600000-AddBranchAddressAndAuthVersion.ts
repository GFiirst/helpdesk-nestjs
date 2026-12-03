import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddBranchAddressAndAuthVersion1796313600000 implements MigrationInterface {
  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('ALTER TABLE "branches" ADD "address" varchar(500)');
    await queryRunner.query('ALTER TABLE "credential" ADD "authVersion" integer NOT NULL DEFAULT 0');
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('ALTER TABLE "credential" DROP COLUMN "authVersion"');
    await queryRunner.query('ALTER TABLE "branches" DROP COLUMN "address"');
  }
}
