package studio.synapse.remote

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import studio.synapse.remote.data.CellModel
import studio.synapse.remote.data.DemoCell
import studio.synapse.remote.data.Outgoing
import studio.synapse.remote.data.Point
import studio.synapse.remote.data.RemoteStore
import studio.synapse.remote.data.SignalState
import studio.synapse.remote.data.SignalValue
import studio.synapse.remote.data.encodeMessage
import studio.synapse.remote.data.parseMessage
import studio.synapse.remote.protocol.Message
import studio.synapse.remote.protocol.Quality
import studio.synapse.remote.protocol.State
import studio.synapse.remote.protocol.Type
import java.io.File

/** Tests run with the module directory (apps/mobile/androidApp) as working directory. */
private val repo = File("../../..").canonicalFile

class ProtocolTest {
    /** A-R2: every example message of the relay spec parses with the generated types. */
    @Test
    fun everyExampleOfTheSpecParses() {
        val files = File(repo, "spec/protocols/examples").listFiles { f -> f.name.endsWith(".json") }.orEmpty()
        assertTrue("examples found", files.size >= 20)
        for (f in files) {
            if (f.name == "replay_file.json") continue
            val m = parseMessage(f.readText())
            assertEquals(f.name, 1L, m.v)
            assertEquals(f.name, f.name.removeSuffix(".json"), m.type.value)
        }
    }

    @Test
    fun outgoingMessagesFollowTheSpec() {
        val hello = encodeMessage(Outgoing.hello(null))
        assertTrue(hello, hello.contains("\"type\":\"hello\"") && hello.contains("\"client\":\"android\""))
        assertFalse("no token field without a token", hello.contains("token"))
        val req = parseMessage(encodeMessage(Outgoing.advisoryEstop("bottling", "estop-1", "test")))
        assertEquals(Type.AdvisoryEstopRequest, req.type)
        assertEquals("bottling", req.cell)
    }
}

class CellModelTest {
    @Test
    fun valueAtAndTrendFollowTime() {
        val m = CellModel("c")
        listOf(0L to 1.0, 100L to 3.0, 50L to 2.0).forEach { (t, v) -> m.add("x", Point(t, SignalValue.Number(v), Quality.Good)) }
        assertNull(m.at("x", -1))
        assertEquals(SignalValue.Number(2.0), m.at("x", 75)?.value)
        assertEquals(listOf(25L to 1.0, 50L to 2.0, 100L to 3.0), m.trend("x", 100, 75))
    }

    @Test
    fun statesHaveTheFiveDesignMeanings() {
        val m = CellModel("c")
        m.add("a", Point(0, SignalValue.Bool(true), Quality.Good))
        m.add("b", Point(0, SignalValue.Bool(false), Quality.Good))
        m.add("c", Point(0, SignalValue.Number(5.0), Quality.Bad))
        m.add("d", Point(0, SignalValue.Bool(true), Quality.Good))
        m.forced.add("d")
        assertEquals(SignalState.ON, m.state("a", 10))
        assertEquals(SignalState.OFF, m.state("b", 10))
        assertEquals(SignalState.FAULT, m.state("c", 10))
        assertEquals(SignalState.FORCED, m.state("d", 10))
        assertEquals(SignalState.UNKNOWN, m.state("missing", 10))
    }
}

class EstopTest {
    /** A-R8: sending a request never shows "stopped"; only the daemon's report does. */
    @Test
    fun stoppedOnlyWhenTheDaemonReportsTripped() {
        val s = RemoteStore("bottling")
        assertEquals(State.Unknown, s.estop.reported)
        val id = s.estop.request()
        assertFalse(s.estop.showsStopped)
        assertNotNull(s.estop.pendingRequest)
        s.apply(parseMessage("""{"v":1,"type":"estop_state","cell":"bottling","state":"released","id":"$id"}"""))
        assertFalse(s.estop.showsStopped)
        assertNull(s.estop.pendingRequest)
        s.apply(parseMessage("""{"v":1,"type":"estop_state","cell":"bottling","state":"tripped"}"""))
        assertTrue(s.estop.showsStopped)
        s.apply(parseMessage("""{"v":1,"type":"deployment_status","cell":"bottling","devices":[{"device":"plc","online":false}]}"""))
        assertEquals(State.Unknown, s.estop.reported)
        assertFalse(s.estop.showsStopped)
    }
}

class DemoTest {
    /** A-R4: the bundled demo cell loads and matches the engine's bottling timings. */
    @Test
    fun demoCellMatchesTheEngine() {
        val assets = File("src/main/assets/demo")
        val demo = DemoCell(File(assets, "bottling.replay.json").readText(), File(assets, "bottling.cell.json").readText())
        val m = demo.model()
        assertEquals("Bottling cell (demo)", m.description?.name)
        // From the engine tests: the beam sees bottle A at 351 ms, the belt stops at 352 ms.
        assertEquals(SignalState.OFF, m.state("at_station", 350_000_000))
        assertEquals(SignalState.ON, m.state("at_station", 351_000_000))
        assertEquals(SignalState.OFF, m.state("conveyor", 352_000_000))
        // Three bottles counted by 12 s.
        assertEquals(SignalValue.Number(3.0), m.at("bottles_done", 12_000_000_000)?.value)
        val tags = m.description?.tags.orEmpty().map { it.id }.toSet()
        assertTrue("every replayed signal is described", m.tags.all { it in tags })
    }

    @Test
    fun replayParsesAsAMessageToo() {
        val m: Message = parseMessage("""{"v":1,"type":"replay_end","cell":"bottling"}""")
        assertEquals(Type.ReplayEnd, m.type)
    }
}
