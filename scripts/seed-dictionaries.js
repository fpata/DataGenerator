import { seedDictionaryDb, resolveDictionaryDbPath } from '../src/generator/dictionaryStore.js';

const reset = process.argv.includes('--reset');
const dbPath = resolveDictionaryDbPath();
const result = seedDictionaryDb(dbPath, { reset });

if (result.seeded) {
  console.log(
    `Created and seeded SQLite dictionary DB at ${result.dbPath} (${result.dictionaryRows.toLocaleString()} total dictionary rows: ${result.fullNameRows.toLocaleString()} full names, ${result.addressRows.toLocaleString()} addresses, ${result.companyRows.toLocaleString()} companies, ${result.companyAddressRows.toLocaleString()} company addresses, ${result.industryRows} industries, plus ${result.locationRows} locations).`
  );
} else {
  console.log(
    `SQLite dictionary DB already populated at ${result.dbPath} (${result.dictionaryRows} dictionary rows). Use --reset to re-seed.`
  );
}
