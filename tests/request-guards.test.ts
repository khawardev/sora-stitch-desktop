import test from 'node:test';
import assert from 'node:assert/strict';
import {checkOrigin} from '../lib/request-origin';
import {jsonBody, resultBlob} from '../lib/api-client';

const req = (headers: Record<string, string>) => new Request('http://app.test/api/x', {method: 'POST', headers: {host: 'app.test', ...headers}});

test('paid routes refuse scripts without Origin, other origins, and floods', () => {
  assert.throws(() => checkOrigin(req({'x-forwarded-for': '1.1.1.1'})), /come from this app/);
  assert.throws(() => checkOrigin(req({origin: 'https://evil.test', 'x-forwarded-for': '1.1.1.1'})), /come from this app/);
  for (let i = 0; i < 120; i++) checkOrigin(req({origin: 'http://app.test', 'x-forwarded-for': '2.2.2.2'}));
  assert.throws(() => checkOrigin(req({origin: 'http://app.test', 'x-forwarded-for': '2.2.2.2'})), /Too many requests/);
  checkOrigin(req({origin: 'http://app.test', 'x-forwarded-for': '3.3.3.3'}));
});

test('in-process MCP calls skip the origin check', () => {
  (globalThis as {stitchAgentImageToken?: string}).stitchAgentImageToken = 'secret';
  checkOrigin(req({'x-stitch-agent-image': 'secret'}));
  assert.throws(() => checkOrigin(req({'x-stitch-agent-image': 'wrong', 'x-forwarded-for': '4.4.4.4'})), /come from this app/);
});

test('outside a browser, bodies stay inline and JSON answers pass through', async () => {
  const big = `data:image/png;base64,${'A'.repeat(300_000)}`;
  assert.equal(await jsonBody({image: big}), JSON.stringify({image: big}));
  const blob = await resultBlob(Response.json({agentImage: {prompt: 'p'}}));
  assert.deepEqual(JSON.parse(await blob.text()), {agentImage: {prompt: 'p'}});
});
