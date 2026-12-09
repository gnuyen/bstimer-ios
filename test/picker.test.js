// Run with: node --test test/
// iOS shows nothing (it only logs a warning) when the device chooser can't be presented, e.g.
// while another screen is animating or an alert is up. The request would then wait until the
// page reloads, and every Connect meanwhile would be refused as "already open". So the bridge
// checks, once presentation has had a chance to start, that the chooser really is on screen,
// and otherwise ends the session and tells the page. A chooser that is still animating in must
// not be cancelled. The simulator has no Bluetooth, so a debug-only launch argument lets it open
// the chooser for the behaviour checks.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const SRC = fs.readFileSync(path.join(__dirname, '..', 'CstimerApp', 'BluetoothBridge.swift'), 'utf8');
const noComments = (s) => s.split('\n').map((l) => l.replace(/\/\/.*$/, '')).join('\n');

function method(name) {
	const src = noComments(SRC);
	const start = src.indexOf(`private func ${name}(`);
	assert.ok(start >= 0, name);
	const next = src.indexOf('\n    private func ', start + 1);
	return src.slice(start, next < 0 ? undefined : next);
}

test('requestDevice checks, after presenting, that the chooser really is on screen', () => {
	const body = method('handleRequestDevice');
	const present = body.indexOf('presenter.present(vc, animated: true)');
	assert.ok(present >= 0, 'presents the chooser');
	const after = body.slice(present);
	const check = after.match(/DispatchQueue\.main\.async \{ \[weak self, weak vc\] in([\s\S]*?)\n        \}/);
	assert.ok(check, 'a check on the next main-queue pass, holding neither the bridge nor the chooser');
	const c = check[1];
	assert.match(c, /self\.picker === vc/, 'only for the session it started (not a later chooser)');
	assert.match(c, /vc\.presentingViewController == nil/, 'not presented');
	assert.match(c, /!vc\.isBeingPresented/, 'and not still animating in');
	assert.match(c, /self\.pickerFailedToShow\(\)/);
});

test('a chooser that failed to show ends the session and rejects the request once', () => {
	const body = method('pickerFailedToShow');
	assert.match(body, /guard let r = pickerReply else \{ return \}/, 'only if the request is still waiting');
	const end = body.indexOf('endPickerSession()');
	const rej = body.indexOf('reject(r, "NotFoundError", "The device chooser couldn\'t open. Try again.")');
	assert.ok(end >= 0 && rej > end, 'ends the session (so the next Connect works), then rejects');
});

test('the simulator chooser switch exists only in debug builds', () => {
	const body = method('handleRequestDevice');
	assert.match(SRC, /#if DEBUG[\s\S]*?"-testPicker"[\s\S]*?#endif/);
	// the availability check still applies in release builds
	assert.match(body, /central\.state != \.poweredOn && central\.state != \.unknown/);
	const hook = SRC.slice(SRC.indexOf('"-testPicker"') - 400, SRC.indexOf('"-testPicker"'));
	assert.match(hook, /#if DEBUG/, '-testPicker sits inside #if DEBUG');
});

test('a debug-only switch skips presenting, so the recovery path can be run in the simulator', () => {
	const body = method('handleRequestDevice');
	assert.match(body, /presenter\.present\(vc, animated: true\)/);
	const i = SRC.indexOf('"-testPickerFail"');
	assert.ok(i >= 0, '-testPickerFail exists');
	const before = SRC.slice(SRC.lastIndexOf('#if DEBUG', i), i);
	assert.ok(before.length > 0 && !before.includes('#endif'), '-testPickerFail sits inside #if DEBUG');
	// in release builds the chooser is always presented
	assert.match(SRC, /#if DEBUG\n\s*if ProcessInfo\.processInfo\.arguments\.contains\("-testPickerFail"\) \{\n\s*skipPresent = true\n\s*\}\n\s*#endif\n\s*if !skipPresent \{\n\s*presenter\.present\(vc, animated: true\)\n\s*\}/);
});
