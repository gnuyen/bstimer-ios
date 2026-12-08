// Behaviour of DialogReply (CstimerApp/DialogReply.swift). Needs a Mac:
//   swiftc CstimerApp/DialogReply.swift test/swift/main.swift -o /tmp/dialogreply && /tmp/dialogreply
// WebKit requires each JS dialog's completion handler to be called exactly once; DialogReply
// guarantees that, falling back to a default answer when the dialog is released untouched.

import Foundation

var failures = 0
func check(_ ok: Bool, _ name: String) {
    print(ok ? "ok - \(name)" : "not ok - \(name)")
    if !ok { failures += 1 }
}

func run() {
    // a tapped button's answer is sent once; later sends and the release add nothing
    var answers: [Bool] = []
    do {
        let reply = DialogReply(fallback: false) { answers.append($0) }
        reply.send(true)
        reply.send(false)
    }
    check(answers == [true], "the first answer is sent, and only once")

    // released untouched (the window went away): the fallback is sent
    var untouched: [Bool] = []
    do {
        _ = DialogReply(fallback: false) { untouched.append($0) }
    }
    check(untouched == [false], "an untouched dialog sends the fallback when released")

    // held by an alert action: nothing is sent until the action is released
    var held: [String?] = []
    var action: (() -> Void)? = nil
    do {
        let reply = DialogReply<String?>(fallback: nil) { held.append($0) }
        action = { reply.send("typed") }
    }
    check(held.isEmpty && action != nil, "nothing is sent while the dialog still holds it")
    action = nil
    check(held.count == 1 && held[0] == nil, "releasing the dialog sends the fallback (nil)")

    // the alert() case: a Void reply
    var calls = 0
    do {
        _ = DialogReply<Void>(fallback: ()) { _ in calls += 1 }
    }
    check(calls == 1, "a Void reply is sent once on release")

    var tapped = 0
    var okAction: (() -> Void)? = nil
    do {
        let reply = DialogReply<Void>(fallback: ()) { _ in tapped += 1 }
        okAction = { reply.send(()) }
    }
    okAction?()
    okAction = nil
    check(tapped == 1, "tapping OK, then releasing the alert, replies once")
}

run()
if failures > 0 {
    print("# \(failures) failed")
    exit(1)
}
print("# all passed")
