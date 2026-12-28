import { MigrationInterface, QueryRunner } from 'typeorm';

export class TillMigration1798416000000 implements MigrationInterface {
  name = 'TillMigration1798416000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TABLE \`till\` (\`id\` int NOT NULL AUTO_INCREMENT, \`createdAt\` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6), \`updatedAt\` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6), \`currentHandler\` varchar(255) NULL, \`defaultHandler\` varchar(255) NOT NULL DEFAULT '', \`name\` varchar(255) NOT NULL, \`socketIds\` varchar(255) NULL, \`location\` varchar(255) NOT NULL DEFAULT '', PRIMARY KEY (\`id\`)) ENGINE=InnoDB`,
    );
    await queryRunner.query(`ALTER TABLE \`api_key\` ADD \`tillId\` int NULL`);
    await queryRunner.query(
      `CREATE UNIQUE INDEX \`REL_f62b622c4626b095696ab8e871\` ON \`api_key\` (\`tillId\`)`,
    );
    await queryRunner.query(
      `ALTER TABLE \`api_key\` ADD CONSTRAINT \`FK_f62b622c4626b095696ab8e8711\` FOREIGN KEY (\`tillId\`) REFERENCES \`till\`(\`id\`) ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    // Without their till these keys could still log in, but belong to nothing
    await queryRunner.query(`DELETE FROM \`api_key\` WHERE \`tillId\` IS NOT NULL`);
    await queryRunner.query(
      `ALTER TABLE \`api_key\` DROP FOREIGN KEY \`FK_f62b622c4626b095696ab8e8711\``,
    );
    await queryRunner.query(`DROP INDEX \`REL_f62b622c4626b095696ab8e871\` ON \`api_key\``);
    await queryRunner.query(`ALTER TABLE \`api_key\` DROP COLUMN \`tillId\``);
    await queryRunner.query(`DROP TABLE \`till\``);
  }
}
