// Run with: node --test test/
// Turning Bluetooth off (the Settings switch) makes iOS report the new state to the app, but not
// a disconnect for each device (tested on an iPhone with a smart cube, build 37). Before this
// change csTimer kept thinking the cube was connected and its pending requests were never
// answered. Now, when Bluetooth leaves "on", every device is dropped the way a disconnect drops
// it, and csTimer hears "disconnected" once per connection, even if iOS reports the disconnect too.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const SRC = fs.readFileSync(path.join(__dirname, '..', 'CstimerApp', 'BluetoothBridge.swift'), 'utf8');
const noComments = (s) => s.split('\n').map((l) => l.replace(/\/\/.*$/, '')).join('\n');
const CODE = noComments(SRC);

function func(signatureStart) {
	const start = CODE.indexOf(signatureStart);
	assert.ok(start >= 0, signatureStart);
	const end = CODE.indexOf('\n    }\n', start);
	return CODE.slice(start, end + 6);
}

const DROP = 'private func dropConnection(_ id: UUID, error: Error?, reason: String)';

test('the bridge tracks which devices are connected', () => {
	assert.match(CODE, /private var connected: Set<UUID> = \[\]/);
	assert.match(func('func centralManager(_ central: CBCentralManager, didConnect peripheral: CBPeripheral)'),
		/connected\.insert\(id\)/);
});

test('dropConnection fails everything waiting on the device and tells the page once', () => {
	const body = func(DROP);
	for (const waiters of ['readWaiters', 'writeWaiters', 'notifyWaiters', 'charWaiters', 'serviceWaiters', 'connectWaiters']) {
		assert.match(body, new RegExp(`${waiters}\\[`), `${waiters} are drained`);
	}
	assert.match(body, /reject\(w, "NetworkError", reason\)/, 'requests are rejected with the reason');
	assert.match(body, /servicesDiscovered\.remove\(id\)/);
	assert.match(body, /connectAttempt\[id\] = nil/);
	// "disconnected" only for a connection the page knows about, and only once
	assert.match(body, /if connected\.remove\(id\) != nil \{\s*emit\(\["type": "disconnected", "deviceId": id\.uuidString\]\)\s*\}/);
	assert.equal((body.match(/emit\(/g) || []).length, 1);
});

test('a disconnect reported by iOS goes through dropConnection', () => {
	const body = func('func centralManager(_ central: CBCentralManager, didDisconnectPeripheral peripheral: CBPeripheral, error: Error?)');
	assert.match(body, /dropConnection\(peripheral\.identifier, error: error, reason: "Device disconnected"\)/);
	assert.doesNotMatch(body, /emit\(/, 'the event is sent by dropConnection only');
});

test('Bluetooth leaving "on" drops every known device', () => {
	const body = func('func centralManagerDidUpdateState(_ central: CBCentralManager)');
	const off = body.match(/if central\.state != \.poweredOn && central\.state != \.unknown \{([\s\S]*?)\n        \}/);
	assert.ok(off, 'a branch for every state other than on (and the initial unknown)');
	const b = off[1];
	assert.match(b, /for id in Set\(peripherals\.keys\)\.union\(connected\)\.union\(connectWaiters\.keys\) \{\s*dropConnection\(id, error: nil, reason: "Bluetooth is off"\)\s*\}/);
	// below poweredOff Apple says CBPeripheral objects become invalid: retrieve them again later
	assert.match(b, /if central\.state\.rawValue < CBManagerState\.poweredOff\.rawValue \{\s*peripherals = \[:\]\s*\}/);
	// the existing availability answer is kept
	assert.match(body, /availabilityWaiters/);
});

test('connect is refused at once while Bluetooth is off', () => {
	const body = func('private func handleConnect(_ body: [String: Any], _ r: @escaping Reply)');
	const auth = body.indexOf('authorizedID(body, r)');
	const check = body.indexOf('if central.state != .poweredOn {');
	assert.ok(auth >= 0 && check > auth, 'after the authorization check');
	assert.match(body, /if central\.state != \.poweredOn \{\s*reject\(r, "NetworkError", "Bluetooth is off"\)\s*return\s*\}/);
	assert.ok(check < body.indexOf('central.connect('), 'before connecting');
});

test('disconnect only asks iOS to disconnect while Bluetooth is on (iOS rejects the call otherwise)', () => {
	const body = func('private func handleDisconnect(_ body: [String: Any], _ r: @escaping Reply)');
	assert.match(body, /if central\.state == \.poweredOn, let p = peripherals\[id\] \{\s*central\.cancelPeripheralConnection\(p\)\s*\}/);
	assert.match(body, /resolve\(r\)/, 'the page is still answered');
});
