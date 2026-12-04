package studio.synapse.remote.data

import studio.synapse.remote.protocol.State

/**
 * Supplementary E-STOP, following the safety rule of spec/protocols/relay.md: the phone
 * only sends an advisory request; the state shown is always the state reported by the
 * daemon (`estop_state`). Sending a request never makes the screen say "stopped".
 */
class EstopModel {
    /** Last state reported by the daemon; `Unknown` until it reports or when offline. */
    var reported: State = State.Unknown
        private set

    /** Id of the request waiting for an answer, if any. */
    var pendingRequest: String? = null
        private set

    private var counter = 0

    /** Records a request; returns its id for the `advisory_estop_request` message. */
    fun request(): String {
        counter += 1
        val id = "estop-$counter"
        pendingRequest = id
        return id
    }

    /** An `estop_state` from the daemon (the answer to a request or a broadcast). */
    fun onReported(state: State, answerTo: String?) {
        reported = state
        if (answerTo == null || answerTo == pendingRequest) pendingRequest = null
    }

    /** The daemon went offline: the state is no longer known. */
    fun onDaemonOffline() {
        reported = State.Unknown
    }

    /** Whether the screen may say the machine is stopped. */
    val showsStopped: Boolean get() = reported == State.Tripped
}
