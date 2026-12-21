// Print a month's rota for the sample team, straight from the engine.
// Usage:  bun scripts/print-rota.ts 2026-12        (from apps/api)
//         bun scripts/print-rota.ts 2026-12 why 25 2   → explain day 25, block 2
import { explainShift, generateRota } from '../src/rota';
import { DEC_2026_HOLIDAYS, SEED_MEMBERS } from '../src/rota/__tests__/fixtures';
import { fmtLocal } from './printHelpers';

const month = process.argv[2] ?? '2026-12';
const result = generateRota({
  month,
  coverage: { blockHours: 8, headcount: 1 },
  members: SEED_MEMBERS,
  holidays: DEC_2026_HOLIDAYS, // sample holidays (real ones come from the holiday service in Phase 2)
  carryOver: {},
  locked: [],
});
const byId = new Map(SEED_MEMBERS.map((m) => [m.id, m]));
const first = (id: string | null) => (id ? byId.get(id)!.name.split(' ')[0]! : '— GAP —');

if (process.argv[3] === 'why') {
  const day = Number(process.argv[4]);
  const block = Number(process.argv[5]);
  const a = result.assignments.find((x) => x.dayIndex === day - 1 && x.blockIndex === block)!;
  const who = a.memberId ? byId.get(a.memberId)! : undefined;
  console.log(`\n${a.startUtc} → ${a.endUtc}` + (who ? `   (${fmtLocal(a.startUtc, a.endUtc, who.timezone)} for ${who.name})` : ''));
  for (const line of explainShift(a, byId)) console.log('  ' + line);
  process.exit(0);
}

console.log(`\nRota ${month} · follow-the-sun 3×8h UTC · sample team\n`);
console.log('Day   00:00–08:00     08:00–16:00     16:00–24:00');
const days = Math.max(...result.assignments.map((a) => a.dayIndex)) + 1;
for (let d = 0; d < days; d++) {
  const row = [0, 1, 2].map((b) => {
    const a = result.assignments.find((x) => x.dayIndex === d && x.blockIndex === b)!;
    const mark = a.flags.includes('QUIET_HOURS_RELAXED') ? ' !' : a.flags.includes('COVERAGE_GAP') ? ' ×' : '';
    return (first(a.memberId) + mark).padEnd(16);
  });
  console.log(String(d + 1).padStart(3) + '   ' + row.join(''));
}
console.log('\n  ! = quiet hours relaxed   × = uncovered\n');

console.log('Member            Shifts  Hours  Wkend  Night h  Points  Class avg');
for (const m of result.metrics) {
  console.log(
    byId.get(m.memberId)!.name.padEnd(18) +
      String(m.shifts).padStart(6) + String(m.hours).padStart(7) + String(m.weekendShifts).padStart(7) +
      String(m.nightHours).padStart(9) + m.points.toFixed(2).padStart(8) + m.peerMean.toFixed(2).padStart(11),
  );
}
console.log(`\nSpread: team ${result.spread.team} · within classes ${JSON.stringify(result.spread.byClass)}`);
for (const f of result.findings) console.log(`\n⚠ ${f.message}\n  → ${f.suggestions.join('  ·  ')}`);
console.log('\nTip: explain one shift with  bun scripts/print-rota.ts ' + month + ' why <day> <block 0-2>\n');
