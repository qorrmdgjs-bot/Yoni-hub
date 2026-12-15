import assert from 'node:assert/strict';
import test from 'node:test';
import { fetchPostings } from '../src/job/sites/remember.ts';

function setup(t, token, responses) {
  const original = process.env.REMEMBER_AUTH_TOKEN;
  const setToken = value => {
    if (value === undefined) delete process.env.REMEMBER_AUTH_TOKEN;
    else process.env.REMEMBER_AUTH_TOKEN = value;
  };
  t.after(() => setToken(original));
  setToken(token);
  const headers = [];
  t.mock.method(globalThis, 'fetch', async (_, options) => {
    headers.push(options.headers.authorization);
    const response = responses.shift();
    return typeof response === 'number' ? new Response(null, { status: response }) : Response.json(response);
  });
  return headers;
}

const listings = { data: [{ id: 1, title: '회계' }] };
const personalized = { ...listings, meta: { logger_info: { user_meta_data: { user_id: 42 } } } };

test('토큰 없이 두 키워드를 검색하고 중복을 제거한다', async t => {
  const headers = setup(t, undefined, [listings, listings]);
  const result = await fetchPostings();
  assert.deepEqual(headers, [undefined, undefined]);
  assert.equal(result.postings.length, 1);
  assert.equal(result.publicSearch, true);
  assert.ok(!result.authFailed);
});

test('로그인 정보가 없는 200 응답은 공개 검색 성공이다', async t => {
  setup(t, 'Token token=expired', [listings, listings]);
  const result = await fetchPostings();
  assert.equal(result.publicSearch, true);
  assert.ok(!result.authFailed);
});

test('로그인 검색을 유지한다', async t => {
  const headers = setup(t, ' Authorization: Token token=example ', [personalized, personalized]);
  assert.equal((await fetchPostings()).publicSearch, false);
  assert.deepEqual(headers, ['Token token=example', 'Token token=example']);
});

for (const status of [401, 403]) {
  test(`${status} 이후 토큰 없이 재검색한다`, async t => {
    const headers = setup(t, 'example', [status, listings, listings]);
    const result = await fetchPostings();
    assert.deepEqual(headers, ['Token token=example', undefined, undefined]);
    assert.equal(result.publicSearch, true);
    assert.ok(!result.authFailed);
    assert.equal(result.postings.length, 1);
  });
}

test('공개 검색도 거부되면 실패를 알리고 이전 결과를 유지한다', async t => {
  setup(t, 'example', [personalized, 401, 403]);
  const result = await fetchPostings();
  assert.equal(result.authFailed, true);
  assert.equal(result.postings.length, 1);
});

test('잘못된 응답을 성공으로 간주하지 않는다', async t => {
  setup(t, undefined, [{}]);
  await assert.rejects(fetchPostings, /공고 목록/);
});
