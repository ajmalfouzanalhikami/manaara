
import { checkPages } from '../../lib/fence-rules.mjs';
import baseline from '../../lib/fence-baseline.mjs';

/* Does the build's own fence rule run here, with its baseline in the bundle?
   One page that must fail (its sources array and its refs fence disagree) and
   one that must pass. */
export async function onRequestGet() {
  const bad = ['---', JSON.stringify({ sources: ['book one', 'book two'] }), '---', ':::refs', '- book one', ':::', ''].join('\n');
  const good = ['---', JSON.stringify({ sources: ['book one'] }), '---', ':::refs', '- book one', ':::', ''].join('\n');
  return new Response(JSON.stringify({
    baselineSlugs: Object.keys(baseline).length,
    bad: checkPages([{ slug: 'probe/bad', raw: bad }], baseline),
    good: checkPages([{ slug: 'probe/good', raw: good }], baseline),
  }, null, 1), { headers: { 'content-type': 'application/json' } });
}
