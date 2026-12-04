package studio.synapse.remote.ui

import android.content.Context
import android.os.Handler
import android.os.Looper
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Button
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.NavigationBar
import androidx.compose.material3.NavigationBarItem
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.RadioButton
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableLongStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import studio.synapse.remote.R
import studio.synapse.remote.data.CellModel
import studio.synapse.remote.data.DemoCell
import studio.synapse.remote.data.Link
import studio.synapse.remote.data.Outgoing
import studio.synapse.remote.data.RelayClient
import studio.synapse.remote.data.RemoteStore
import studio.synapse.remote.data.SignalState
import studio.synapse.remote.data.SignalValue
import studio.synapse.remote.protocol.Quality
import studio.synapse.remote.protocol.State

private enum class Tab { CELLS, TELEMETRY, ESTOP, SETTINGS }

/** Saved settings (no secrets beyond the optional pairing token, kept on the device). */
private class Settings(context: Context) {
    private val p = context.getSharedPreferences("remote", Context.MODE_PRIVATE)
    var useRelay: Boolean
        get() = p.getBoolean("relay", false)
        set(v) = p.edit().putBoolean("relay", v).apply()
    var url: String
        get() = p.getString("url", "ws://10.0.2.2:8000/relay") ?: ""
        set(v) = p.edit().putString("url", v).apply()
    var token: String
        get() = p.getString("token", "") ?: ""
        set(v) = p.edit().putString("token", v).apply()
    var cell: String
        get() = p.getString("cell", "bottling") ?: "bottling"
        set(v) = p.edit().putString("cell", v).apply()
    var theme: ThemeChoice
        get() = runCatching { ThemeChoice.valueOf(p.getString("theme", "SYSTEM") ?: "SYSTEM") }.getOrDefault(ThemeChoice.SYSTEM)
        set(v) = p.edit().putString("theme", v.name).apply()
}

@Composable
fun App(context: Context) {
    val settings = remember { Settings(context) }
    var theme by remember { mutableStateOf(settings.theme) }
    var useRelay by remember { mutableStateOf(settings.useRelay) }
    var generation by remember { mutableIntStateOf(0) }
    val demo = remember {
        DemoCell(
            context.assets.open("demo/bottling.replay.json").bufferedReader().readText(),
            context.assets.open("demo/bottling.cell.json").bufferedReader().readText(),
        )
    }
    val store = remember(useRelay, generation) {
        RemoteStore(if (useRelay) settings.cell else demo.replay.header.cell).also { if (!useRelay) it.reset(demo.model()) }
    }
    var tick by remember { mutableLongStateOf(0L) }
    var link by remember { mutableStateOf(Link.OFFLINE) }
    var relay by remember { mutableStateOf<RelayClient?>(null) }
    val scope = rememberCoroutineScope()

    // Demo: play the engine's replay in real time, in a loop.
    LaunchedEffect(useRelay, generation) {
        if (useRelay) return@LaunchedEffect
        val start = System.nanoTime()
        while (true) {
            store.setNow((System.nanoTime() - start) % demo.loopNs)
            tick += 1
            delay(100)
        }
    }

    // Relay: connect, apply messages on the main thread.
    DisposableEffect(useRelay, generation) {
        if (!useRelay) return@DisposableEffect onDispose {}
        val main = Handler(Looper.getMainLooper())
        val client = RelayClient(
            url = settings.url, token = settings.token, cell = settings.cell,
            onMessage = { m -> main.post { store.apply(m); tick += 1 } },
            onLink = { l -> main.post { link = l } },
        )
        relay = client
        client.start()
        onDispose {
            client.stop()
            relay = null
        }
    }

    var tab by remember { mutableStateOf(Tab.CELLS) }
    SynapseTheme(theme) {
        Scaffold(
            bottomBar = {
                NavigationBar {
                    listOf(
                        Tab.CELLS to R.string.tab_cells, Tab.TELEMETRY to R.string.tab_telemetry,
                        Tab.ESTOP to R.string.tab_estop, Tab.SETTINGS to R.string.tab_settings,
                    ).forEach { (t, label) ->
                        NavigationBarItem(
                            selected = tab == t, onClick = { tab = t },
                            icon = { Text(when (t) { Tab.CELLS -> "▦"; Tab.TELEMETRY -> "∿"; Tab.ESTOP -> "■"; Tab.SETTINGS -> "⚙" }) },
                            label = { Text(stringResource(label)) },
                        )
                    }
                }
            },
        ) { inner ->
            // `tick` is read so every screen recomposes when data arrives.
            val now = if (tick >= 0) store.nowNs else 0L
            Column(Modifier.padding(inner).fillMaxSize().background(MaterialTheme.colorScheme.background).padding(16.dp)) {
                SourceBadge(useRelay, link, settings.url)
                Spacer(Modifier.height(12.dp))
                when (tab) {
                    Tab.CELLS -> CellScreen(store.model, now, useRelay, link)
                    Tab.TELEMETRY -> TelemetryScreen(store.model, now)
                    Tab.ESTOP -> EstopScreen(
                        reported = store.estop.reported,
                        pending = store.estop.pendingRequest != null,
                        demo = !useRelay,
                        onRequest = {
                            val id = store.estop.request()
                            if (useRelay) {
                                relay?.send(Outgoing.advisoryEstop(settings.cell, id, "phone request"))
                            } else {
                                // Demo daemon: answers with its circuit state after 300 ms.
                                scope.launch {
                                    delay(300)
                                    store.estop.onReported(State.Tripped, id)
                                    tick += 1
                                }
                            }
                            tick += 1
                        },
                        onDemoReset = {
                            store.estop.onReported(State.Released, null)
                            tick += 1
                        },
                    )
                    Tab.SETTINGS -> SettingsScreen(
                        useRelay = useRelay,
                        url = settings.url, token = settings.token, cell = settings.cell, theme = theme,
                        onApply = { relayOn, url, token, cell ->
                            settings.url = url
                            settings.token = token
                            settings.cell = cell
                            settings.useRelay = relayOn
                            useRelay = relayOn
                            generation += 1
                        },
                        onTheme = {
                            settings.theme = it
                            theme = it
                        },
                    )
                }
            }
        }
    }
}

@Composable
private fun SourceBadge(useRelay: Boolean, link: Link, url: String) {
    val t = LocalTokens.current
    val text = if (useRelay) {
        val l = stringResource(
            when (link) { Link.OFFLINE -> R.string.link_offline; Link.CONNECTING -> R.string.link_connecting; Link.CONNECTED -> R.string.link_connected },
        )
        stringResource(R.string.relay_badge, "$l · $url")
    } else {
        stringResource(R.string.demo_badge)
    }
    Text(
        text, fontSize = 12.sp, color = t.textSecondary,
        modifier = Modifier.border(1.dp, t.borderDefault, RoundedCornerShape(8.dp)).padding(horizontal = 10.dp, vertical = 4.dp),
    )
}

@Composable
private fun Card(content: @Composable () -> Unit) {
    val t = LocalTokens.current
    Column(
        Modifier.fillMaxWidth().padding(vertical = 4.dp)
            .background(t.bgPanel, RoundedCornerShape(12.dp))
            .border(1.dp, t.borderDefault, RoundedCornerShape(12.dp))
            .padding(12.dp),
    ) { content() }
}

@Composable
private fun Heading(text: String) {
    Text(text, fontSize = 20.sp, fontWeight = FontWeight.SemiBold, modifier = Modifier.padding(top = 8.dp, bottom = 4.dp))
}

@Composable
private fun stateWord(s: SignalState): String = stringResource(
    when (s) {
        SignalState.ON -> R.string.state_on
        SignalState.OFF -> R.string.state_off
        SignalState.FAULT -> R.string.state_fault
        SignalState.FORCED -> R.string.state_forced
        SignalState.UNKNOWN -> R.string.state_unknown
    },
)

/** A state chip: coloured bar, icon and word (never colour alone). */
@Composable
private fun StateChip(s: SignalState) {
    val t = LocalTokens.current
    Row(verticalAlignment = Alignment.CenterVertically, modifier = Modifier.background(t.bgRaised, RoundedCornerShape(4.dp))) {
        Box(Modifier.width(4.dp).height(24.dp).background(t.signal(s)))
        Text("${icon(s)} ${stateWord(s)}", fontSize = 12.sp, modifier = Modifier.padding(horizontal = 8.dp))
    }
}

@Composable
private fun CellScreen(model: CellModel, now: Long, useRelay: Boolean, link: Link) {
    val t = LocalTokens.current
    val d = model.description
    val faults = model.faults.filter { it.first <= now }
    val status = when {
        useRelay && link != Link.CONNECTED -> SignalState.UNKNOWN to R.string.cell_offline
        faults.isNotEmpty() -> SignalState.FAULT to R.string.cell_fault
        else -> SignalState.ON to R.string.cell_running
    }
    LazyColumn {
        item {
            Card {
                Text(d?.name ?: model.cell, fontSize = 20.sp, fontWeight = FontWeight.SemiBold)
                Spacer(Modifier.height(6.dp))
                Row(verticalAlignment = Alignment.CenterVertically) {
                    StateChip(status.first)
                    Spacer(Modifier.width(8.dp))
                    Text(stringResource(status.second), color = t.textSecondary)
                    Spacer(Modifier.width(8.dp))
                    Text(stringResource(R.string.time_now, "%.1f".format(now / 1e9)), fontFamily = FontFamily.Monospace, fontSize = 12.sp, color = t.textSecondary)
                }
            }
            Heading(stringResource(R.string.devices))
        }
        items(d?.devices.orEmpty()) { dev ->
            val status = model.devices[dev.id]
            Card {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Box(Modifier.size(12.dp).background(t.device(dev.kind), CircleShape))
                    Spacer(Modifier.width(8.dp))
                    Text(dev.id, fontWeight = FontWeight.SemiBold)
                    Spacer(Modifier.width(8.dp))
                    Text(dev.kind.uppercase(), fontSize = 12.sp, color = t.textSecondary)
                    Spacer(Modifier.weight(1f))
                    val word = when {
                        status?.online == false -> R.string.device_offline
                        status?.online == true -> R.string.device_online
                        else -> if (dev.simulated) R.string.device_simulated else R.string.device_online
                    }
                    StateChip(if (status?.online == false) SignalState.OFF else SignalState.ON)
                    Spacer(Modifier.width(6.dp))
                    Text(stringResource(word), fontSize = 12.sp, color = t.textSecondary)
                }
            }
        }
        item { Heading(stringResource(R.string.links)) }
        items(d?.links.orEmpty()) { l ->
            Card {
                Text("${l.from} → ${l.to}", fontFamily = FontFamily.Monospace)
                Text(
                    stringResource(R.string.link_budget, (l.budget.maxLatencyNS / 1_000_000).toString(), (l.budget.heartbeatNS / 1_000_000).toString()),
                    fontSize = 12.sp, color = t.textSecondary,
                )
            }
        }
        item {
            Heading(stringResource(R.string.alarms))
            if (faults.isEmpty()) {
                Text(stringResource(R.string.no_alarms), color = t.textSecondary)
            } else {
                faults.takeLast(10).reversed().forEach { (at, name) ->
                    Card { Row { StateChip(SignalState.FAULT); Spacer(Modifier.width(8.dp)); Text("$name · %.1f s".format(at / 1e9)) } }
                }
            }
        }
    }
}

private const val WINDOW_NS = 60_000_000_000L

@Composable
private fun TelemetryScreen(model: CellModel, now: Long) {
    val t = LocalTokens.current
    val units = model.description?.tags.orEmpty().associate { it.id to it.unit }
    LazyColumn(verticalArrangement = Arrangement.spacedBy(4.dp)) {
        items(model.tags.toList()) { id ->
            val p = model.at(id, now)
            val s = model.state(id, now)
            val value = when (val v = p?.value) {
                is SignalValue.Bool -> stateWord(if (v.on) SignalState.ON else SignalState.OFF)
                is SignalValue.Number -> if (v.value % 1.0 == 0.0) v.value.toLong().toString() else "%.2f".format(v.value)
                is SignalValue.Text -> v.text
                null -> stringResource(R.string.unit_none)
            }
            Card {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Column(Modifier.weight(1f)) {
                        Text(id, fontFamily = FontFamily.Monospace, fontSize = 13.sp)
                        if (p?.quality == Quality.Stale) Text(stringResource(R.string.quality_stale), fontSize = 11.sp, color = t.statusWarning)
                    }
                    Text("$value ${units[id] ?: ""}".trim(), fontFamily = FontFamily.Monospace, fontSize = 16.sp)
                    Spacer(Modifier.width(8.dp))
                    StateChip(s)
                }
                val trend = model.trend(id, now, WINDOW_NS)
                if (p?.value is SignalValue.Number && trend.size > 1) {
                    Spacer(Modifier.height(6.dp))
                    Trend(trend, now, t.accentDefault, t.borderDefault)
                    Text(stringResource(R.string.trend_60s), fontSize = 11.sp, color = t.textSecondary)
                }
            }
        }
    }
}

/** Step chart of the last 60 s (values hold until the next sample). */
@Composable
private fun Trend(points: List<Pair<Long, Double>>, now: Long, line: Color, axis: Color) {
    val min = points.minOf { it.second }
    val max = points.maxOf { it.second }
    val span = if (max - min == 0.0) 1.0 else max - min
    Canvas(Modifier.fillMaxWidth().height(48.dp).semantics { contentDescription = "trend" }) {
        val x = { tNs: Long -> ((tNs - (now - WINDOW_NS)).toFloat() / WINDOW_NS) * size.width }
        val y = { v: Double -> size.height - ((v - min) / span).toFloat() * size.height }
        drawLine(axis, Offset(0f, size.height), Offset(size.width, size.height), 1f)
        for (i in points.indices) {
            val (t0, v0) = points[i]
            val t1 = points.getOrNull(i + 1)?.first ?: now
            drawLine(line, Offset(x(t0), y(v0)), Offset(x(t1), y(v0)), 3f)
            points.getOrNull(i + 1)?.let { (_, v1) -> drawLine(line, Offset(x(t1), y(v0)), Offset(x(t1), y(v1)), 3f) }
        }
    }
}

@Composable
private fun EstopScreen(reported: State, pending: Boolean, demo: Boolean, onRequest: () -> Unit, onDemoReset: () -> Unit) {
    val t = LocalTokens.current
    var holding by remember { mutableStateOf(false) }
    var progress by remember { mutableStateOf(0f) }
    LaunchedEffect(holding) {
        progress = 0f
        if (!holding) return@LaunchedEffect
        val start = System.nanoTime()
        while (holding) {
            progress = ((System.nanoTime() - start) / 1e9f).coerceAtMost(1f)
            if (progress >= 1f) {
                onRequest()
                holding = false
                break
            }
            delay(16)
        }
    }
    Column {
        Heading(stringResource(R.string.estop_title))
        Text(stringResource(R.string.estop_notice), color = t.textSecondary)
        Spacer(Modifier.height(16.dp))
        Box(
            Modifier.fillMaxWidth().height(140.dp)
                .background(t.signalFault.copy(alpha = 0.15f + 0.6f * progress), RoundedCornerShape(12.dp))
                .border(2.dp, t.signalFault, RoundedCornerShape(12.dp))
                .semantics { contentDescription = "supplementary E-STOP, hold one second" }
                .pointerInput(Unit) {
                    detectTapGestures(onPress = {
                        holding = true
                        tryAwaitRelease()
                        holding = false
                    })
                },
            contentAlignment = Alignment.Center,
        ) {
            Text("△ ${stringResource(R.string.estop_hold)}", fontSize = 16.sp, fontWeight = FontWeight.SemiBold)
        }
        Spacer(Modifier.height(16.dp))
        if (pending) Text(stringResource(R.string.estop_sent), color = t.statusInfo)
        Card {
            Text(stringResource(R.string.estop_reported), fontSize = 12.sp, color = t.textSecondary)
            Spacer(Modifier.height(4.dp))
            val (state, word) = when (reported) {
                State.Tripped -> SignalState.FAULT to R.string.estop_tripped
                State.Released -> SignalState.ON to R.string.estop_released
                State.Unknown -> SignalState.UNKNOWN to R.string.estop_unknown
            }
            Row(verticalAlignment = Alignment.CenterVertically) {
                StateChip(state)
                Spacer(Modifier.width(8.dp))
                Text(stringResource(word))
            }
        }
        if (demo) {
            Spacer(Modifier.height(8.dp))
            Text(stringResource(R.string.estop_demo_note), fontSize = 12.sp, color = t.textSecondary)
            OutlinedButton(onClick = onDemoReset) { Text(stringResource(R.string.estop_demo_reset)) }
        }
    }
}

@Composable
private fun SettingsScreen(
    useRelay: Boolean, url: String, token: String, cell: String, theme: ThemeChoice,
    onApply: (Boolean, String, String, String) -> Unit, onTheme: (ThemeChoice) -> Unit,
) {
    val t = LocalTokens.current
    var relay by remember { mutableStateOf(useRelay) }
    var u by remember { mutableStateOf(url) }
    var tok by remember { mutableStateOf(token) }
    var c by remember { mutableStateOf(cell) }
    LazyColumn {
        item {
            Heading(stringResource(R.string.settings_source))
            Row(verticalAlignment = Alignment.CenterVertically, modifier = Modifier.clickable { relay = false }) {
                RadioButton(selected = !relay, onClick = { relay = false })
                Text(stringResource(R.string.settings_demo))
            }
            Row(verticalAlignment = Alignment.CenterVertically, modifier = Modifier.clickable { relay = true }) {
                RadioButton(selected = relay, onClick = { relay = true })
                Text(stringResource(R.string.settings_relay))
            }
            if (relay) {
                OutlinedTextField(u, { u = it }, label = { Text(stringResource(R.string.settings_url)) }, singleLine = true, modifier = Modifier.fillMaxWidth())
                OutlinedTextField(tok, { tok = it }, label = { Text(stringResource(R.string.settings_token)) }, singleLine = true, modifier = Modifier.fillMaxWidth())
                OutlinedTextField(c, { c = it }, label = { Text(stringResource(R.string.settings_cell)) }, singleLine = true, modifier = Modifier.fillMaxWidth())
            }
            Spacer(Modifier.height(8.dp))
            Button(
                onClick = { onApply(relay, u.trim(), tok.trim(), c.trim().ifEmpty { "bottling" }) },
                enabled = !relay || u.startsWith("ws://") || u.startsWith("wss://"),
            ) { Text(stringResource(R.string.settings_connect)) }
            Heading(stringResource(R.string.settings_theme))
            listOf(ThemeChoice.SYSTEM to R.string.theme_system, ThemeChoice.DARK to R.string.theme_dark, ThemeChoice.LIGHT to R.string.theme_light).forEach { (choice, label) ->
                Row(verticalAlignment = Alignment.CenterVertically, modifier = Modifier.clickable { onTheme(choice) }) {
                    RadioButton(selected = theme == choice, onClick = { onTheme(choice) })
                    Text(stringResource(label))
                }
            }
            Spacer(Modifier.height(16.dp))
            Text(stringResource(R.string.settings_about), fontSize = 12.sp, color = t.textSecondary)
        }
    }
}
