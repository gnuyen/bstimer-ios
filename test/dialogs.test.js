// Run with: node --test test/
// csTimer's alert(), confirm() and prompt() are shown as native alerts. WebKit hands the app a
// completion handler for each and raises an exception (crashing the app) if that handler is
// released without being called: App Store crash reports for build 36 show exactly that, when
// the window went away while a confirm() was on screen. Every reply therefore goes through
// DialogReply, which sends it once, and sends the fallback answer if the dialog disappears
// untouched. test/swift/main.swift checks DialogReply's behaviour (run it on a Mac).
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
const noComments = (s) => s.split('\n').map((l) => l.replace(/\/\/.*$/, '')).join('\n');

const HANDLERS = [
	// [delegate method, fallback answer, expected sends: button actions + no-presenter branch]
	['runJavaScriptAlertPanelWithMessage', '()', ['()']],
	['runJavaScriptConfirmPanelWithMessage', 'false', ['false', 'true']],
	['runJavaScriptTextInputPanelWithPrompt', 'nil', ['nil', 'text ?? ""']],
];

function handlerBody(name) {
	const src = noComments(read('CstimerApp/WebViewController.swift'));
	const start = src.indexOf(name);
	assert.ok(start >= 0, `${name} in WebViewController.swift`);
	const next = src.indexOf('\n    func ', start + 1);
	return src.slice(start, next < 0 ? undefined : next);
}

test('DialogReply lives in its own file without UIKit, so it can be tested on its own', () => {
	const src = noComments(read('CstimerApp/DialogReply.swift'));
	assert.doesNotMatch(src, /import UIKit/);
	assert.match(src, /final class DialogReply<Value>/);
	assert.match(src, /init\(fallback: Value, _ reply: @escaping \(Value\) -> Void\)/);
	assert.match(src, /func send\(_ value: Value\)/);
	assert.match(src, /deinit\s*\{/);
});

for (const [name, fallback, answers] of HANDLERS) {
	test(`${name} replies only through DialogReply, with ${fallback} if the dialog goes away`, () => {
		const body = handlerBody(name);
		const esc = fallback.replace(/[()]/g, '\\$&');
		assert.match(body, new RegExp(`let reply = DialogReply(<[^>]+>)?\\(fallback: ${esc}[,)]`),
			'one DialogReply per dialog, created with the fallback answer');
		// WebKit's handler is only ever handed to DialogReply, never called directly
		for (const line of body.split('\n').filter((l) => /completionHandler/.test(l))) {
			if (/@escaping/.test(line)) continue; // the method's own signature
			assert.match(line, /DialogReply/, `completionHandler used outside DialogReply: ${line.trim()}`);
		}
		for (const a of answers) {
			assert.ok(body.includes(`reply.send(${a})`), `a button sends ${a}`);
		}
		// with no view controller to present on, it answers at once
		assert.match(body, /\} else \{\s*reply\.send\(/);
	});
}

test('the Swift behaviour test exists and covers the untouched-dialog case', () => {
	const t = read('test/swift/main.swift');
	assert.match(t, /DialogReply/);
	assert.match(t, /fallback/);
});
