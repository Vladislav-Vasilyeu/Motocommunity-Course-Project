// Public read-only filter data used by moto.av.by; no credentials or user adverts are retained.
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import assert from 'node:assert/strict';

const root = new URL('../', import.meta.url);
const snapshotFile = new URL('scripts/data/motorcycle-catalog-avby.json', root);
const cache = new URL('output/catalog-avby/batches/', root);
const source = 'https://moto.av.by/';
const api = 'https://web-api.av.by/offer-types/moto/filters/main/init';
const tidy = text => String(text).replace(/\s+/gu, ' ').trim();
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

async function get(url) {
  for (let attempt = 0; attempt < 3; attempt++) {
    let response;
    try { response = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0', Accept: 'application/json,text/html' }, signal: AbortSignal.timeout(30_000) }); }
    catch (error) { if (attempt === 2) throw error; await sleep(1000 * (attempt + 1)); continue; }
    if (response.ok) return response.text();
    // Stop on access restrictions/rate limits rather than trying to work around them.
    if (response.status < 500 || attempt === 2) throw new Error(`Catalog source returned HTTP ${response.status}: ${url}`);
    await sleep(1000 * (attempt + 1));
  }
}
function brandsProperty(value) {
  if (!value || typeof value !== 'object') return null;
  if (value.name === 'brands' && Array.isArray(value.value)) return value;
  for (const nested of Object.values(value)) { const found = brandsProperty(nested); if (found) return found; }
  return null;
}
function validate(rows) {
  assert(rows.length > 100, 'Incomplete make list');
  assert.equal(new Set(rows.map(row => row.make.toLocaleLowerCase('ru'))).size, rows.length, 'Duplicate makes');
  for (const row of rows) {
    assert(row.make && row.make.length <= 60, `Invalid make: ${row.make}`);
    assert.equal(new Set(row.models.map(name => name.toLocaleLowerCase('ru'))).size, row.models.length, `Duplicate models: ${row.make}`);
    for (const model of row.models) assert(model && model.length <= 80, `Invalid model: ${row.make} ${model}`);
  }
}
async function download() {
  const html = await get(source);
  const match = html.match(/<script\b[^>]*\bid="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/);
  assert(match, 'Source page has no initial catalog data');
  const props = JSON.parse(match[1]).props.initialState.properties.main.propertyMap.brands.value[0];
  const brands = props.brand.options.map(option => ({ id: option.id, make: tidy(option.label) }));
  assert.equal(new Set(brands.map(row => row.id)).size, brands.length);
  assert(brands.length > 100);
  const batches = [];
  for (let offset = 0; offset < brands.length; offset += 5) batches.push(brands.slice(offset, offset + 5));
  await mkdir(cache, { recursive: true });
  const byId = new Map();
  let next = 0;
  async function worker() {
    while (next < batches.length) {
      const batch = batches[next++];
      const query = new URLSearchParams(batch.map((brand, i) => [`brands[${i}][brand]`, String(brand.id)]));
      const url = `${api}?${query}`;
      const filename = new URL(batch.map(brand => brand.id).join('-') + '.json', cache);
      let payload;
      if (process.argv.includes('--resume')) { try { payload = JSON.parse(await readFile(filename, 'utf8')); } catch {} }
      if (!payload) payload = JSON.parse(await get(url));
      const properties = brandsProperty(payload);
      assert(properties, 'Response has no makes/models');
      // Cache the dictionary only, never listings, seller details or page analytics.
      await writeFile(filename, JSON.stringify({ name: 'brands', value: properties.value }));
      for (const brand of batch) {
        const group = properties.value.map(fields => Object.fromEntries(fields.map(field => [field.name, field]))).find(fields => fields.brand.value?.id === brand.id);
        assert(group && Array.isArray(group.model.options), `Missing models for ${brand.make}`);
        const models = [...new Set(group.model.options.map(option => tidy(option.label)))];
        byId.set(brand.id, { id: brand.id, make: brand.make, models });
      }
      console.log(`Catalog ${byId.size}/${brands.length} makes`);
      await sleep(300);
    }
  }
  // Two bounded read workers, five makes per request, and a local resumable cache.
  await Promise.all([worker(), worker()]);
  const rows = brands.map(brand => byId.get(brand.id));
  validate(rows);
  const snapshot = { source, endpoint: api, retrievedAt: new Date().toISOString(), makeCount: rows.length, modelCount: rows.reduce((count, row) => count + row.models.length, 0), makes: rows };
  await writeFile(snapshotFile, JSON.stringify(snapshot, null, 2) + '\n');
  return snapshot;
}

const snapshot = process.argv.includes('--offline') ? JSON.parse(await readFile(snapshotFile, 'utf8')) : await download();
validate(snapshot.makes);
assert.equal(snapshot.makeCount, snapshot.makes.length);
assert.equal(snapshot.modelCount, snapshot.makes.reduce((count, row) => count + row.models.length, 0));
const supplement = JSON.parse(await readFile(new URL('scripts/data/motorcycle-catalog-supplement.json', root), 'utf8'));
const rows = snapshot.makes.map(row => ({ make: row.make, models: [...row.models], source: `${source}filter?${new URLSearchParams({ 'brands[0][brand]': String(row.id) })}` }));
let extraModels = 0;
for (const extra of supplement) {
  let row = rows.find(row => row.make.toLocaleLowerCase('ru') === extra.make.toLocaleLowerCase('ru'));
  if (!row) { row = { ...extra, models: [] }; rows.push(row); }
  for (const model of extra.models) if (!row.models.some(name => name.toLocaleLowerCase('ru') === model.toLocaleLowerCase('ru'))) { row.models.push(model); extraModels++; }
}
for (const row of rows) row.models.sort((a, b) => a.localeCompare(b, 'ru', { numeric: true }));
rows.sort((a, b) => a.make.localeCompare(b.make, 'en', { numeric: true }));
validate(rows);
rows.push({ make: 'Кастом', models: [], source: 'MotoClub: self-built motorcycle' });
const hash = createHash('sha256').update(JSON.stringify(snapshot.makes)).digest('hex');
const metadata = { source, retrievedAt: snapshot.retrievedAt, avbyMakeCount: snapshot.makeCount, avbyModelCount: snapshot.modelCount, supplementaryModelCount: extraModels, sourceSha256: hash };
const generated = `// Generated by scripts/update-motorcycle-catalog.mjs. Do not edit by hand.\n// Complete captured av.by make/model options, plus preserved manufacturer-sourced models.\n// Кастом is a MotoClub addition; it is rendered as a model for each make by MakeModelFields.\nexport const motorcycleCatalogSnapshot = ${JSON.stringify(metadata, null, 2)} as const\n\nexport const motorcycleCatalog: ReadonlyArray<{ make: string; models: readonly string[]; source: string }> = [\n${rows.map(row => '  ' + JSON.stringify(row) + ',').join('\n')}\n]\n`;
await writeFile(new URL('src/features/garage/motorcycleCatalog.ts', root), generated);
console.log(JSON.stringify({ makes: snapshot.makeCount, avbyModels: snapshot.modelCount, supplementaryModels: extraModels, customMake: true, sourceSha256: hash, output: fileURLToPath(new URL('src/features/garage/motorcycleCatalog.ts', root)) }));
