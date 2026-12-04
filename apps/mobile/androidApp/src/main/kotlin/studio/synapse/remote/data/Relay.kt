package studio.synapse.remote.data

import kotlinx.serialization.json.JsonPrimitive
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.Response
import okhttp3.WebSocket
import okhttp3.WebSocketListener
import studio.synapse.remote.protocol.ChannelElement
import studio.synapse.remote.protocol.Client
import studio.synapse.remote.protocol.Message
import studio.synapse.remote.protocol.Type
import java.util.concurrent.Executors
import java.util.concurrent.ScheduledFuture
import java.util.concurrent.TimeUnit

/** Messages a client sends (spec/protocols/relay.md). */
object Outgoing {
    fun hello(token: String?) = Message(
        v = 1, type = Type.Hello, client = Client.Android, protocol = 1,
        clientVersion = "0.1.0", token = token?.takeIf { it.isNotBlank() },
    )

    fun subscribe(cell: String) = Message(
        v = 1, type = Type.Subscribe, cell = cell, id = JsonPrimitive("sub-$cell"),
        channels = listOf(ChannelElement.Cell, ChannelElement.Telemetry, ChannelElement.Deployment, ChannelElement.Safety),
    )

    fun ping(nowNs: Long) = Message(v = 1, type = Type.Ping, tNS = nowNs)

    fun advisoryEstop(cell: String, requestId: String, reason: String) = Message(
        v = 1, type = Type.AdvisoryEstopRequest, cell = cell, id = JsonPrimitive(requestId), reason = reason,
    )
}

/** Connection state shown in Settings and on the cell screen. */
enum class Link { OFFLINE, CONNECTING, CONNECTED }

/**
 * WebSocket client of the relay: `hello` first, `subscribe` after `welcome`, `ping` every
 * 15 s, reconnect with backoff (1, 2, 4 ... 30 s). Tokens are never logged.
 */
class RelayClient(
    private val url: String,
    private val token: String?,
    private val cell: String,
    private val onMessage: (Message) -> Unit,
    private val onLink: (Link) -> Unit,
) {
    private val http = OkHttpClient.Builder().pingInterval(0, TimeUnit.SECONDS).build()
    private val timer = Executors.newSingleThreadScheduledExecutor()
    private var socket: WebSocket? = null
    private var pinger: ScheduledFuture<*>? = null
    private var attempt = 0
    @Volatile private var closed = false

    fun start() {
        closed = false
        connect()
    }

    fun stop() {
        closed = true
        pinger?.cancel(false)
        socket?.close(1000, "bye")
        timer.shutdownNow()
        onLink(Link.OFFLINE)
    }

    fun send(m: Message): Boolean = socket?.send(encodeMessage(m)) ?: false

    private fun connect() {
        if (closed) return
        onLink(Link.CONNECTING)
        socket = http.newWebSocket(Request.Builder().url(url).build(), object : WebSocketListener() {
            override fun onOpen(webSocket: WebSocket, response: Response) {
                webSocket.send(encodeMessage(Outgoing.hello(token)))
            }

            override fun onMessage(webSocket: WebSocket, text: String) {
                val m = runCatching { parseMessage(text) }.getOrNull() ?: return
                if (m.type == Type.Welcome) {
                    attempt = 0
                    onLink(Link.CONNECTED)
                    webSocket.send(encodeMessage(Outgoing.subscribe(cell)))
                    pinger = timer.scheduleWithFixedDelay(
                        { webSocket.send(encodeMessage(Outgoing.ping(System.nanoTime()))) }, 15, 15, TimeUnit.SECONDS,
                    )
                }
                onMessage(m)
            }

            override fun onFailure(webSocket: WebSocket, t: Throwable, response: Response?) = retry()

            override fun onClosed(webSocket: WebSocket, code: Int, reason: String) = retry()
        })
    }

    private fun retry() {
        pinger?.cancel(false)
        onLink(Link.OFFLINE)
        if (closed) return
        val delay = minOf(30L, 1L shl minOf(attempt, 5))
        attempt += 1
        runCatching { timer.schedule({ connect() }, delay, TimeUnit.SECONDS) }
    }
}
