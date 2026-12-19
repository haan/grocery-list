const path = require('node:path');
const { promisify } = require('node:util');
const glob = require('glob');

test('Jest can match an absolute coverage pattern with native path separators', () => {
  expect(glob.sync(path.resolve(__dirname, '*.cjs'))).toContain(path.resolve(__dirname, 'index.cjs'));
});

test('test-exclude can promisify glob and still use its synchronous method', async () => {
  const find = promisify(glob);
  const options = { cwd: __dirname, nodir: true, ignore: ['package.json'] };
  const files = await find('*', options);
  expect(files).toContain('index.cjs');
  expect(files).not.toContain('package.json');
  expect(find.sync('*', options).sort()).toEqual(files.sort());
});
