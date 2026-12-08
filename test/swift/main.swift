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

    // the bridges' case: WebKit's (result, error) reply, wrapped as the bridges do it
    var sent: [(Any?, String?)] = []
    var waiters: [(Any?, String?) -> Void] = []
    do {
        let once = DialogReply<(Any?, String?)>(fallback: (nil, "AbortError: dropped")) { sent.append(($0.0, $0.1)) }
        let reply: (Any?, String?) -> Void = { once.send(($0, $1)) }
        waiters = [reply, reply]          // e.g. a stored waiter answered by two callbacks
    }
    waiters[0](true, nil)
    waiters[1](nil, "NetworkError: late timeout")
    check(sent.count == 1 && (sent[0].0 as? Bool) == true && sent[0].1 == nil,
          "a bridge reply answered twice reaches WebKit once")
    waiters = []
    check(sent.count == 1, "releasing an answered reply sends nothing more")

    var dropped: [(Any?, String?)] = []
    var pending: [(Any?, String?) -> Void] = []
    do {
        let once = DialogReply<(Any?, String?)>(fallback: (nil, "AbortError: dropped")) { dropped.append(($0.0, $0.1)) }
        pending.append { once.send(($0, $1)) }
    }
    check(dropped.isEmpty && !pending.isEmpty, "a waiting reply sends nothing while it is held")
    pending = []                          // the bridge was destroyed
    check(dropped.count == 1 && dropped[0].0 == nil && dropped[0].1 == "AbortError: dropped",
          "a reply dropped unanswered sends the fallback error")
}

run()
if failures > 0 {
    print("# \(failures) failed")
    exit(1)
}
print("# all passed")
