// End-to-end tests: start the built server over stdio, call its tools.
// Discord is replaced by test/fake-discord.mjs, so no network or token is used.
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const registerUrl = pathToFileURL(path.join(root, 'test', 'register.mjs')).href;

const ALPHA_ID = '1000000000000000001';
const ALPHA_GENERAL = '1000000000000000011';
const BETA_GENERAL = '1000000000000000021';
const BETA_RANDOM = '1000000000000000022';

async function startServer(extraEnv = {}, logFile) {
  const transport = new StdioClientTransport({
    command: process.execPath,
    args: ['--import', registerUrl, 'build/index.js'],
    cwd: root,
    env: { ...process.env, DISCORD_TOKEN: 'offline-test-token', FAKE_DISCORD_LOG: logFile, ...extraEnv },
    stderr: 'pipe',
  });
  const client = new Client({ name: 'discordmcp-tests', version: '0.0.0' });
  await client.connect(transport);
  return client;
}

function textOf(result) {
  return result.content.map((c) => c.text).join('\n');
}

function sentLog(logFile) {
  if (!existsSync(logFile)) return [];
  return readFileSync(logFile, 'utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l));
}

const workDir = mkdtempSync(path.join(tmpdir(), 'discordmcp-test-'));

describe('two guilds (bot in Alpha and Beta)', () => {
  const logFile = path.join(workDir, 'two.log');
  let client;

  before(async () => {
    client = await startServer({}, logFile);
  });
  after(async () => {
    await client?.close();
  });

  test('exposes send-message and read-messages', async () => {
    const { tools } = await client.listTools();
    assert.deepEqual(tools.map((t) => t.name).sort(), ['read-messages', 'send-message']);
  });

  test('send-message with server name sends to that server', async () => {
    const res = await client.callTool({
      name: 'send-message',
      arguments: { server: 'Beta', channel: 'general', message: 'oi beta' },
    });
    assert.match(textOf(res), /in Beta/);
    const last = sentLog(logFile).at(-1);
    assert.equal(last.channelId, BETA_GENERAL);
    assert.equal(last.content, 'oi beta');
  });

  test('send-message with server ID sends to that server', async () => {
    const res = await client.callTool({
      name: 'send-message',
      arguments: { server: ALPHA_ID, channel: 'general', message: 'oi alpha' },
    });
    assert.match(textOf(res), /in Alpha/);
    assert.equal(sentLog(logFile).at(-1).channelId, ALPHA_GENERAL);
  });

  test('channel ID combined with the matching server works', async () => {
    const res = await client.callTool({
      name: 'send-message',
      arguments: { server: 'Beta', channel: BETA_RANDOM, message: 'by id' },
    });
    assert.match(textOf(res), /#random in Beta/);
  });

  test('channel ID from another server is rejected', async () => {
    await assert.rejects(
      client.callTool({
        name: 'send-message',
        arguments: { server: 'Alpha', channel: BETA_RANDOM, message: 'should not send' },
      }),
      /not found in server "Alpha"/,
    );
  });

  test('channel name without server is rejected when bot is in several servers', async () => {
    await assert.rejects(
      client.callTool({
        name: 'send-message',
        arguments: { channel: 'general', message: 'ambiguous' },
      }),
      /Bot is in multiple servers/,
    );
  });

  test('read-messages with server name reads from that server only', async () => {
    const res = await client.callTool({
      name: 'read-messages',
      arguments: { server: 'Beta', channel: 'general', limit: 2 },
    });
    const messages = JSON.parse(textOf(res));
    assert.equal(messages.length, 2);
    for (const m of messages) assert.equal(m.server, 'Beta');
  });

  test('read-messages validates limit range', async () => {
    await assert.rejects(
      client.callTool({ name: 'read-messages', arguments: { server: 'Beta', channel: 'general', limit: 500 } }),
      /Invalid arguments: limit/,
    );
  });
});

describe('one guild (bot only in Alpha)', () => {
  const logFile = path.join(workDir, 'one.log');
  let client;

  before(async () => {
    client = await startServer({ FAKE_GUILDS: 'one' }, logFile);
  });
  after(async () => {
    await client?.close();
  });

  test('send-message without server still works', async () => {
    const res = await client.callTool({
      name: 'send-message',
      arguments: { channel: 'general', message: 'single guild' },
    });
    assert.match(textOf(res), /in Alpha/);
    assert.equal(sentLog(logFile).at(-1).channelId, ALPHA_GENERAL);
  });
});
