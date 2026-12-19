import { readText, writeText } from '../fileStore';

const mockWrite = jest.fn();
const mockRead = jest.fn();
jest.mock('expo-file-system', () => ({
  File: jest.fn((uri: string) => ({
    uri, exists: true, create: jest.fn(), write: mockWrite, text: mockRead,
  })),
}));

const uri = 'file:///test/diagnostics.txt';

test('reports the file URI only after the asynchronous write completes', async () => {
  const pending = Promise.withResolvers<void>();
  mockWrite.mockReturnValueOnce(pending.promise);
  const done = jest.fn();
  const result = writeText(uri, 'diagnostic').then(done);
  await Promise.resolve();
  expect(done).not.toHaveBeenCalled();
  pending.resolve();
  await result;
  expect(done).toHaveBeenCalledWith(uri);
});

test('failed asynchronous I/O stays best effort', async () => {
  mockWrite.mockRejectedValueOnce(new Error('disk full'));
  mockRead.mockRejectedValueOnce(new Error('file removed'));
  await expect(writeText(uri, 'diagnostic')).resolves.toBeNull();
  await expect(readText(uri)).resolves.toBeNull();
});
