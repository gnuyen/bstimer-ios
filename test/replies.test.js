// Run with: node --test test/
// The page's requests to the Bluetooth and iCloud bridges come with a WebKit reply handler.
// WebKit raises an exception (crashing the app) when one is called twice (WebKit bug 226863),
// and a reply still waiting when the bridge is destroyed would otherwise be released unsent.
// Each bridge therefore wraps the handler in DialogReply as soon as a message arrives: a second
// answer is ignored, and a dropped one sends an error. test/swift/main.swift checks the
// tuple case of DialogReply on a Mac.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
const noComments = (s) => s.split('\n').map((l) => l.replace(/\/\/.*$/, '')).join('\n');

const BRIDGES = [
	['CstimerApp/BluetoothBridge.swift', '"AbortError: The app dropped this request"'],
	['CstimerApp/CloudBridge.swift', '"iCloud: the app dropped this request"'],
];

function entryBody(file) {
	const src = noComments(read(file));
	const start = src.indexOf('func userContentController(');
	assert.ok(start >= 0, `userContentController in ${file}`);
	const next = src.indexOf('\n    func ', start + 1);
	const end = src.indexOf('\n    }\n', start);
	return src.slice(start, Math.min(next < 0 ? Infinity : next, end < 0 ? Infinity : end + 6));
}

for (const [file, fallback] of BRIDGES) {
	test(`${path.basename(file)} wraps every reply so it is sent once, or the fallback error if dropped`, () => {
		const body = entryBody(file);
		const lines = body.split('\n');
		const first = lines.slice(1).map((l) => l.trim()).filter(Boolean);
		assert.equal(first[0], `let once = DialogReply<(Any?, String?)>(fallback: (nil, ${fallback})) { replyHandler($0.0, $0.1) }`,
			'the first line wraps WebKit\'s handler');
		assert.equal(first[1], 'let reply: (Any?, String?) -> Void = { once.send(($0, $1)) }',
			'the second line makes the reply the rest of the method uses');
		// WebKit's own handler appears only in the signature and the wrapping line
		const uses = lines.filter((l) => /\breplyHandler\b/.test(l));
		assert.equal(uses.length, 2, `replyHandler used only in the signature and DialogReply:\n${uses.join('\n')}`);
		assert.match(body, /\(reply\)|, reply\)/, 'the ops get the wrapped reply');
	});
}

test('the Swift behaviour test covers the bridge (tuple) case', () => {
	const t = read('test/swift/main.swift');
	assert.match(t, /DialogReply<\(Any\?, String\?\)>/);
});
