const assert = require('node:assert/strict');
const { test } = require('node:test');
const { LinkPoller } = require('../dist/linkPoller');
const { TagRegistry } = require('../dist/TagRegistry');
const { ModbusAdapter } = require('../dist/adapters/ModbusAdapter');

// A link that drops must come back without restarting the process, its tags
// must read BAD while it is down, and one protocol's failure must not stop the
// other being polled.

async function registryWithDefaults() {
  const registry = new TagRegistry();
  // No tags.json beside dist in a test build: the default tags load.
  await registry.loadTags();
  return registry;
}

function fakeAdapter({ up = true, failConnects = 0, readThrows = false } = {}) {
  const adapter = {
    up,
    connects: 0,
    reads: 0,
    readThrows,
    isConnected: () => adapter.up,
    connect: async () => {
      adapter.connects += 1;
      if (adapter.connects <= failConnects) throw new Error('refused');
      adapter.up = true;
    },
    readValues: async (ids) => {
      adapter.reads += 1;
      if (adapter.readThrows) throw new Error('session closed');
      return ids.map((tagId) => ({ tagId, value: 7, quality: 'GOOD', timestamp: 0 }));
    },
  };
  return adapter;
}

test('a dropped link is reconnected with backoff, and its tags read BAD meanwhile', async () => {
  const registry = await registryWithDefaults();
  const adapter = fakeAdapter({ up: true, failConnects: 1 });
  const sent = [];
  let now = 0;
  const poller = new LinkPoller('modbus', adapter, registry, (id, v, q) => sent.push([id, q]), 1000, 30000, () => now);

  await poller.poll();
  assert.equal(registry.getValue('SILO_ALPHA.LT001.PV').quality, 'GOOD');
  assert.equal(poller.isUp(), true);

  adapter.up = false; // the PLC drops the socket
  await poller.poll(); // first reconnect attempt is refused
  assert.equal(adapter.connects, 1);
  assert.equal(registry.getValue('SILO_ALPHA.LT001.PV').quality, 'BAD');
  assert.equal(poller.isUp(), false);
  assert.ok(sent.some(([id, q]) => id === 'SILO_ALPHA.LT001.PV' && q === 'BAD'));

  now += 500; // inside the backoff: no new attempt
  await poller.poll();
  assert.equal(adapter.connects, 1);

  now += 2000; // past it: reconnects and reads again
  await poller.poll();
  assert.equal(adapter.connects, 2);
  assert.equal(registry.getValue('SILO_ALPHA.LT001.PV').quality, 'GOOD');
  assert.equal(poller.isUp(), true);
});

test('a throwing read marks only its own protocol BAD and the other is still polled', async () => {
  const registry = await registryWithDefaults();
  const opcua = fakeAdapter({ readThrows: true });
  const modbus = fakeAdapter();
  const pollers = [
    new LinkPoller('opcua', opcua, registry, () => {}, 1000, 30000, () => 0),
    new LinkPoller('modbus', modbus, registry, () => {}, 1000, 30000, () => 0),
  ];
  for (const poller of pollers) await poller.poll();

  assert.equal(modbus.reads, 1);
  assert.equal(registry.getValue('SILO_ALPHA.LT001.PV').quality, 'GOOD');
  assert.equal(registry.getValue('RM101.ST001.PV').quality, 'BAD');
  assert.equal(pollers[0].isUp(), false);
});

test('the Modbus adapter tries again after its socket closed', async () => {
  const adapter = new ModbusAdapter('127.0.0.1', 502);
  let opens = 0;
  const fakeClient = () => ({
    isOpen: false,
    connectTCP: async function () {
      opens += 1;
      this.isOpen = true;
    },
    setTimeout() {},
    close(cb) {
      this.isOpen = false;
      if (cb) cb();
    },
  });
  adapter.createClient = fakeClient;
  adapter.client = fakeClient();

  await adapter.connect();
  assert.equal(adapter.isConnected(), true);
  adapter.client.isOpen = false; // the device closed the socket
  assert.equal(adapter.isConnected(), false);
  await adapter.connect();
  assert.equal(opens, 2);
  assert.equal(adapter.isConnected(), true);
});
