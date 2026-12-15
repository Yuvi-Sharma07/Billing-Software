// Regenerates src/data/india-locations.json from the country-state-city package.
// The app only needs Indian states and cities, so it ships this ~50 KB extract
// instead of the full ~9 MB world dataset.
//
// Run with: npm run generate:locations
// Data source: country-state-city (GPL-3.0).
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { State, City } from 'country-state-city';

const states = State.getStatesOfCountry('IN')
  .map((s) => ({
    name: s.name,
    isoCode: s.isoCode,
    cities: [...new Set(City.getCitiesOfState('IN', s.isoCode).map((c) => c.name))].sort()
  }))
  .sort((a, b) => a.name.localeCompare(b.name));

const out = fileURLToPath(new URL('../src/data/india-locations.json', import.meta.url));
writeFileSync(out, JSON.stringify(states) + '\n');
console.log(`Wrote ${states.length} states to ${out}`);
