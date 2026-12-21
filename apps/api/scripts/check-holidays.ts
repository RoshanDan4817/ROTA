// Live check of the holiday sources for every supported country (hits the internet).
// Usage (from apps/api):  bun scripts/check-holidays.ts 2026
import { COUNTRIES } from '@rota/shared';
import { fetchGoogle } from '../src/holidays/googleIcal';
import { fetchNager } from '../src/holidays/nager';

const year = Number(process.argv[2] ?? new Date().getFullYear());
console.log(`Holiday sources for ${year}\n`);
for (const c of COUNTRIES) {
  let line = `${c.code}  ${c.name.padEnd(22)}`;
  try {
    const n = await fetchNager(c.code, year);
    if (n) {
      console.log(`${line}Nager.Date      ${String(n.length).padStart(3)}  e.g. ${n.at(-1)?.date} ${n.at(-1)?.name}`);
      continue;
    }
    const g = await fetchGoogle(c.code, year);
    if (g) {
      console.log(`${line}Google Calendar ${String(g.length).padStart(3)}  e.g. ${g.at(-1)?.date} ${g.at(-1)?.name}`);
      continue;
    }
    console.log(`${line}NO DATA — lead must add holidays manually`);
  } catch (e) {
    console.log(`${line}ERROR ${(e as Error).message}`);
  }
}
