import { MigrationInterface, QueryRunner } from 'typeorm';

export class LightsSequenceTempoMigration1798848000000 implements MigrationInterface {
  name = 'LightsSequenceTempoMigration1798848000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE \`lights_sequence\` ADD \`tempos\` text NULL`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE \`lights_sequence\` DROP COLUMN \`tempos\``);
  }
}
