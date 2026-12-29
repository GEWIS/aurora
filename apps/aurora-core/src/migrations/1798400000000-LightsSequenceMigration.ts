import { MigrationInterface, QueryRunner } from 'typeorm';

const MOVEMENT_EFFECTS = [
  'SearchLight',
  'TableRotate',
  'ClassicRotate',
  'RandomPosition',
  'FixedPosition',
  'ZigZag',
];

interface Cue {
  trackUri: string;
  groupId: number;
  timestamp: number;
  duration: number;
  effect: string;
  effectProps: string;
}

const laneOf = ({ groupId, effect }: Cue) => {
  if (effect === 'Strobe') return `${groupId}:strobe`;
  return `${groupId}:${MOVEMENT_EFFECTS.includes(effect) ? 'movement' : 'color'}`;
};

/**
 * Cut away the parts of cues that are covered by a cue that starts later in the same lane.
 * Those parts were not visible, because the effect that started last was drawn on top.
 */
function removeOverlap(cues: Cue[]): Cue[] {
  return cues.reduce<Cue[]>((visible, cue) => {
    const start = cue.timestamp;
    const end = start + cue.duration;
    const remaining = visible.flatMap((other) => {
      const otherEnd = other.timestamp + other.duration;
      if (laneOf(other) !== laneOf(cue) || otherEnd <= start || other.timestamp >= end) {
        return [other];
      }
      return [
        { ...other, duration: start - other.timestamp },
        { ...other, timestamp: end, duration: otherEnd - end },
      ].filter((part) => part.duration > 0);
    });
    return [...remaining, cue];
  }, []);
}

export class LightsSequenceMigration1798400000000 implements MigrationInterface {
  name = 'LightsSequenceMigration1798400000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TABLE \`lights_sequence\` (\`id\` int NOT NULL AUTO_INCREMENT, \`createdAt\` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6), \`updatedAt\` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6), \`trackUri\` varchar(255) NOT NULL, \`title\` varchar(255) NOT NULL, \`artist\` varchar(255) NOT NULL, \`coverUrl\` varchar(255) NULL, \`durationMs\` int NOT NULL, \`enabled\` tinyint NOT NULL DEFAULT 1, UNIQUE INDEX \`IDX_cb8dc133e8a1e1d0f957728ce3\` (\`trackUri\`), PRIMARY KEY (\`id\`)) ENGINE=InnoDB`,
    );
    await queryRunner.query(
      `CREATE TABLE \`lights_sequence_cue\` (\`id\` int NOT NULL AUTO_INCREMENT, \`createdAt\` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6), \`updatedAt\` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6), \`sequenceId\` int NOT NULL, \`groupId\` int NOT NULL, \`timestamp\` int NOT NULL, \`duration\` int NOT NULL, \`effectName\` varchar(255) NOT NULL, \`effectProps\` text NOT NULL, PRIMARY KEY (\`id\`)) ENGINE=InnoDB`,
    );
    await queryRunner.query(
      `ALTER TABLE \`lights_sequence_cue\` ADD CONSTRAINT \`FK_46bb8528794e4a191a7b308accb\` FOREIGN KEY (\`sequenceId\`) REFERENCES \`lights_sequence\`(\`id\`) ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE \`lights_sequence_cue\` ADD CONSTRAINT \`FK_8deaccdfcbd0173200103a07f93\` FOREIGN KEY (\`groupId\`) REFERENCES \`lights_group\`(\`id\`) ON DELETE CASCADE ON UPDATE NO ACTION`,
    );

    const rows: Cue[] = await queryRunner.query(
      `SELECT e.\`trackUri\`, g.\`lightsGroupId\` AS \`groupId\`, e.\`timestamp\`, e.\`duration\`, e.\`effect\`, e.\`effectProps\`
       FROM \`lights_track_effect\` e
       JOIN \`lights_track_effect_light_groups_lights_group\` g ON g.\`lightsTrackEffectId\` = e.\`id\`
       WHERE e.\`duration\` > 0
       ORDER BY e.\`timestamp\`, e.\`id\``,
    );
    for (const trackUri of new Set(rows.map((r) => r.trackUri))) {
      const cues = removeOverlap(rows.filter((r) => r.trackUri === trackUri));
      const durationMs = Math.max(...cues.map((c) => c.timestamp + c.duration));
      const { insertId } = await queryRunner.query(
        'INSERT INTO `lights_sequence` (`trackUri`, `title`, `artist`, `durationMs`) VALUES (?, ?, ?, ?)',
        [trackUri, trackUri, '', durationMs],
      );
      for (const c of cues) {
        await queryRunner.query(
          'INSERT INTO `lights_sequence_cue` (`sequenceId`, `groupId`, `timestamp`, `duration`, `effectName`, `effectProps`) VALUES (?, ?, ?, ?, ?, ?)',
          [insertId, c.groupId, c.timestamp, c.duration, c.effect, c.effectProps],
        );
      }
    }

    await queryRunner.query('DROP TABLE `lights_track_effect_light_groups_lights_group`');
    await queryRunner.query('DROP TABLE `lights_track_effect`');
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TABLE \`lights_track_effect\` (\`id\` int NOT NULL AUTO_INCREMENT, \`createdAt\` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6), \`updatedAt\` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6), \`trackUri\` varchar(255) NOT NULL, \`timestamp\` int NOT NULL, \`duration\` int NOT NULL, \`effect\` varchar(255) NOT NULL, \`effectProps\` varchar(255) NOT NULL, PRIMARY KEY (\`id\`)) ENGINE=InnoDB`,
    );
    await queryRunner.query(
      `CREATE TABLE \`lights_track_effect_light_groups_lights_group\` (\`lightsTrackEffectId\` int NOT NULL, \`lightsGroupId\` int NOT NULL, INDEX \`IDX_060843627d49dedcdf8407697f\` (\`lightsTrackEffectId\`), INDEX \`IDX_29578efadc1103dd42476c4212\` (\`lightsGroupId\`), PRIMARY KEY (\`lightsTrackEffectId\`, \`lightsGroupId\`)) ENGINE=InnoDB`,
    );
    await queryRunner.query(
      `ALTER TABLE \`lights_track_effect_light_groups_lights_group\` ADD CONSTRAINT \`FK_060843627d49dedcdf8407697fc\` FOREIGN KEY (\`lightsTrackEffectId\`) REFERENCES \`lights_track_effect\`(\`id\`) ON DELETE CASCADE ON UPDATE CASCADE`,
    );
    await queryRunner.query(
      `ALTER TABLE \`lights_track_effect_light_groups_lights_group\` ADD CONSTRAINT \`FK_29578efadc1103dd42476c42126\` FOREIGN KEY (\`lightsGroupId\`) REFERENCES \`lights_group\`(\`id\`) ON DELETE CASCADE ON UPDATE CASCADE`,
    );
    await queryRunner.query(
      `INSERT INTO \`lights_track_effect\` (\`id\`, \`trackUri\`, \`timestamp\`, \`duration\`, \`effect\`, \`effectProps\`)
       SELECT c.\`id\`, s.\`trackUri\`, c.\`timestamp\`, c.\`duration\`, c.\`effectName\`, c.\`effectProps\`
       FROM \`lights_sequence_cue\` c JOIN \`lights_sequence\` s ON s.\`id\` = c.\`sequenceId\`
       WHERE CHAR_LENGTH(c.\`effectProps\`) <= 255`,
    );
    await queryRunner.query(
      `INSERT INTO \`lights_track_effect_light_groups_lights_group\` (\`lightsTrackEffectId\`, \`lightsGroupId\`)
       SELECT c.\`id\`, c.\`groupId\` FROM \`lights_sequence_cue\` c JOIN \`lights_track_effect\` e ON e.\`id\` = c.\`id\``,
    );
    await queryRunner.query('DROP TABLE `lights_sequence_cue`');
    await queryRunner.query('DROP TABLE `lights_sequence`');
  }
}
