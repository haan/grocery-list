import * as fs from 'node:fs';
import * as path from 'node:path';
import * as fc from 'fast-check';
import { runIntentFuzz } from './harness';

test('a failed async assessment saves a shrunk case that replays the same failure', async () => {
  const appRoot = path.resolve('tmp', 'harness-replay-test');
  const command = fc.constant<fc.Command<object, object>>({
    check: () => true,
    run: () => { throw new Error('test oracle breach'); },
    toString: () => 'fail()',
  });
  const setup = () => ({ model: {}, real: {} });
  await expect(runIntentFuzz({
    appRoot, app: 'test', model: 'replay', seed: 42, numRuns: 20,
    commands: [command], setup,
  })).rejects.toThrow('test oracle breach');

  const file = path.join(appRoot, 'qa', 'regressions', 'replay-seed-42.json');
  const fixture = JSON.parse(fs.readFileSync(file, 'utf8'));
  expect(fixture.story).toContain('fail()');
  const property = fc.property(fc.commands([command], { maxCommands: 60 }), cmds => {
    fc.modelRun(setup, cmds);
  });
  await expect(fc.assert(property, {
    seed: fixture.seed, path: fixture.path, numRuns: 1, endOnFailure: true,
  })).rejects.toThrow();
});
