import { AxiosError } from 'axios';
import { expect, it } from 'vitest';
import { createRequestKey } from './requestKey';

const rejected = (status: number) =>
  new AxiosError('fallo', 'ERR_BAD_REQUEST', undefined, undefined, {
    status,
    statusText: '',
    headers: {},
    config: {} as never,
    data: {},
  });

it('repeats the key after a failure, except when the server says it is spent', () => {
  const requestKey = createRequestKey();
  const first = requestKey.for('a');
  requestKey.failed(new AxiosError('sin red'));
  requestKey.failed(rejected(503));
  expect(requestKey.for('a')).toBe(first);
  requestKey.failed(rejected(409));
  expect(requestKey.for('a')).not.toBe(first);
});
