import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { DataSource } from 'typeorm';
import { entities } from './entities';

class MetadataDataSource extends DataSource {
  async loadMetadata(): Promise<void> {
    await this.buildMetadatas();
  }
}

describe('Helpdesk entity mappings', () => {
  const source = new MetadataDataSource({ type: 'postgres', entities });
  const dbml = readFileSync(resolve(__dirname, '../../docs/helpdesk.dbml'), 'utf8');
  const tables = [...dbml.matchAll(/^Table (\w+) \{([\s\S]*?)^\}/gm)];

  beforeAll(async () => {
    await source.loadMetadata();
  });

  it('maps every documented table and column without adding lifecycle columns to historical records', () => {
    expect(source.entityMetadatas.map((entity) => entity.tableName).sort()).toEqual(tables.map((table) => table[1]).sort());
    for (const [, name, body] of tables) {
      const metadata = source.entityMetadatas.find((entity) => entity.tableName === name)!;
      const columns = [...body.matchAll(/^ {2}(\w+) (\w+(?:\(\d+\))?)(?: (\[[^\n]+\]))?$/gm)];
      expect(metadata.columns.map((column) => column.databaseName).sort()).toEqual(columns.map((column) => column[1]).sort());
      for (const [, columnName, type, settings = ''] of columns) {
        const column = metadata.columns.find((item) => item.databaseName === columnName)!;
        expect({ table: name, column: columnName, nullable: column.isNullable }).toEqual({
          table: name,
          column: columnName,
          nullable: !settings.includes('not null') && !settings.includes('pk'),
        });
        const length = type.match(/\((\d+)\)/)?.[1];
        if (length) expect(column.length).toBe(length);
        const enumDefinition = dbml.match(new RegExp(`^Enum ${type} \\{([^}]+)\\}`, 'm'));
        if (enumDefinition) expect(column.enum).toEqual(enumDefinition[1].trim().split(/\s+/));
      }
    }
  });

  it('keeps active email uniqueness on the lookup hash and allows only one open SLA pause', () => {
    const credential = source.entityMetadatas.find((entity) => entity.tableName === 'credential')!;
    const emailIndex = credential.indices.find((index) => index.name === 'credential_email_hash_unique_active')!;
    expect(emailIndex.columns.map((column) => column.databaseName)).toEqual(['emailHash']);
    expect(emailIndex.isUnique).toBe(true);
    expect(emailIndex.where).toBe('"deletedAt" IS NULL');

    const pause = source.entityMetadatas.find((entity) => entity.tableName === 'ticket_sla_pause')!;
    const openIndex = pause.indices.find((index) => index.name === 'UQ_ticket_sla_pause_open')!;
    expect(openIndex.columns.map((column) => column.databaseName)).toEqual(['ticketId']);
    expect(openIndex.isUnique).toBe(true);
    expect(openIndex.where).toBe('"endedAt" IS NULL');
  });

  it('prevents an attachment from referencing a comment from a different ticket', () => {
    const attachment = source.entityMetadatas.find((entity) => entity.tableName === 'ticket_attachment')!;
    const commentKey = attachment.foreignKeys.find((key) => key.referencedEntityMetadata.tableName === 'ticket_comment')!;
    expect(commentKey.columns.map((column) => column.databaseName)).toEqual(['commentId', 'ticketId']);
    expect(commentKey.referencedColumns.map((column) => column.databaseName)).toEqual(['id', 'ticketId']);
  });
});
