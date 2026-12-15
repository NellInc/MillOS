const assert = require('node:assert/strict');
const { test } = require('node:test');
const { spawn } = require('node:child_process');
const path = require('node:path');
const { TagRegistry } = require('../dist/TagRegistry');
const { ModbusAdapter } = require('../dist/adapters/ModbusAdapter');
const { OPCUAAdapter } = require('../dist/adapters/OPCUAAdapter');
const { registerAdapterTags, parseAllowedOrigins } = require('../dist/tagRegistration');

test('registerAdapterTags maps all 6 distinct Modbus slave/offset pairs and 4 OPC-UA NodeIds from tags.json', async () => {
  const registry = new TagRegistry();
  await registry.loadTags();

  const opcua = new OPCUAAdapter('opc.tcp://127.0.0.1:4840');
  const modbus = new ModbusAdapter('127.0.0.1', 502);

  const counts = registerAdapterTags(registry, opcua, modbus);
  assert.equal(counts.opcuaCount, 4);
  assert.equal(counts.modbusCount, 6);

  // Verify OPC-UA reads request the exact NodeIds (not logical tag IDs)
  const { StatusCodes } = require('node-opcua-client');
  const seenNodeIds = [];
  opcua.session = {
    read: async (nodes) => {
      for (const n of nodes) seenNodeIds.push(n.nodeId);
      return nodes.map(() => ({
        value: { value: 42 },
        statusCode: StatusCodes.Good,
        sourceTimestamp: new Date(1000),
      }));
    },
  };
  const opcuaIds = registry.getTagsByProtocol('opcua').map((t) => t.id);
  const opcuaVals = await opcua.readValues(opcuaIds);
  assert.equal(opcuaVals.length, 4);
  assert.deepEqual(seenNodeIds, [
    'ns=2;s=RM101.Speed',
    'ns=2;s=RM101.Temperature',
    'ns=2;s=RM101.Vibration',
    'ns=2;s=RM101.Current',
  ]);

  // Verify Modbus reads target all 6 distinct (slaveId, address, count) triples
  let currentSlave = null;
  const seenModbus = [];
  modbus.client = {
    isOpen: true,
    setID(id) {
      currentSlave = id;
    },
    async readHoldingRegisters(address, count) {
      seenModbus.push(`${currentSlave}:${address}:${count}`);
      return { data: new Array(count).fill(0) };
    },
  };
  const modbusIds = registry.getTagsByProtocol('modbus').map((t) => t.id);
  const modbusVals = await modbus.readValues(modbusIds);
  assert.equal(modbusVals.length, 6);
  assert.deepEqual(seenModbus, [
    '1:0:2',
    '1:2:2',
    '1:4:2',
    '2:100:2',
    '2:102:2',
    '2:104:2',
  ]);
});

test('parseAllowedOrigins honors both ALLOWED_ORIGINS and k8s CORS_ORIGIN', () => {
  const origins = parseAllowedOrigins({
    ALLOWED_ORIGINS: 'https://millos.example.com, ',
    CORS_ORIGIN: 'https://scada.example.com',
  });
  assert.ok(origins.includes('http://localhost:5173'));
  assert.ok(origins.includes('https://millos.example.com'));
  assert.ok(origins.includes('https://scada.example.com'));
});

test('production /health accepts headerless probes while /tags remains protected by CORS and API key', async (t) => {
  const port = 39100 + Math.floor(Math.random() * 700);
  const apiKey = 'test-prod-secret-key';
  const entry = path.join(__dirname, '..', 'dist', 'index.js');
  const child = spawn(process.execPath, [entry], {
    env: {
      ...process.env,
      NODE_ENV: 'production',
      PORT: String(port),
      SCADA_API_KEY: apiKey,
      CORS_ORIGIN: 'https://millos.example.com',
      OPCUA_ENDPOINT: '',
      MODBUS_HOST: '',
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  t.after(() => {
    child.kill('SIGINT');
  });

  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('scada-proxy startup timeout')), 8000);
    let stderr = '';
    child.stderr.on('data', (chunk) => {
      stderr += chunk.toString();
    });
    child.stdout.on('data', (chunk) => {
      if (chunk.toString().includes(`Listening on http://localhost:${port}`)) {
        clearTimeout(timer);
        resolve();
      }
    });
    child.on('exit', (code) => {
      clearTimeout(timer);
      reject(new Error(`scada-proxy exited early (${code}): ${stderr}`));
    });
  });

  // 1. Headerless k8s/Docker probe to /health MUST succeed with 200
  const healthRes = await fetch(`http://127.0.0.1:${port}/health`);
  assert.equal(healthRes.status, 200);
  const healthBody = await healthRes.json();
  assert.equal(healthBody.status, 'ok');

  // 2. Headerless request to protected /tags MUST be rejected in production (CORS or 401)
  const noOriginTags = await fetch(`http://127.0.0.1:${port}/tags`);
  assert.notEqual(noOriginTags.status, 200);

  // 3. Allowed origin without API key MUST receive 401
  const noKeyTags = await fetch(`http://127.0.0.1:${port}/tags`, {
    headers: { Origin: 'https://millos.example.com' },
  });
  assert.equal(noKeyTags.status, 401);

  // 4. Allowed origin WITH valid API key succeeds
  const authedTags = await fetch(`http://127.0.0.1:${port}/tags`, {
    headers: {
      Origin: 'https://millos.example.com',
      'x-api-key': apiKey,
    },
  });
  assert.equal(authedTags.status, 200);
  const installed = (await authedTags.json()).tags[0].tagId;
  const read = (tagIds) => fetch(`http://127.0.0.1:${port}/tags/batch`, {
    method: 'POST',
    headers: { Origin: 'https://millos.example.com', 'x-api-key': apiKey, 'Content-Type': 'application/json' },
    body: JSON.stringify({ tagIds }),
  });
  const batch = await (await read([installed, 'UNINSTALLED'])).json();
  assert.deepEqual(batch.tags.map((tag) => tag.tagId), [installed]);
  assert.deepEqual(batch.unmappedTagIds, ['UNINSTALLED']);
  assert.equal((await read([null])).status, 400);

  // Native control frames cannot satisfy the browser's application heartbeat.
  const WebSocket = require('ws');
  const socket = new WebSocket(`ws://127.0.0.1:${port}/ws`, {
    headers: { Origin: 'https://millos.example.com', 'x-api-key': apiKey },
  });
  try {
    const reply = await new Promise((resolve, reject) => {
      const deadline = setTimeout(() => reject(new Error('No browser heartbeat reply')), 5000);
      socket.on('close', () => clearTimeout(deadline));
      socket.on('error', reject);
      socket.on('open', () => socket.send(JSON.stringify({ type: 'ping' })));
      socket.on('message', (bytes) => {
        const data = JSON.parse(bytes);
        if (data.type !== 'snapshot') resolve(data);
      });
      socket.on('close', () => reject(new Error('Closed before heartbeat response')));
    });
    assert.deepEqual(reply, { type: 'pong' });
  } finally {
    socket.close();
  }
});
