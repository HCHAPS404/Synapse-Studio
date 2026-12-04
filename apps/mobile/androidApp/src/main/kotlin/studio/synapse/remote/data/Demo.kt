package studio.synapse.remote.data

import studio.synapse.remote.protocol.Message
import studio.synapse.remote.protocol.Quality
import studio.synapse.remote.protocol.Replay
import studio.synapse.remote.protocol.Type

/**
 * The demo cell: the bottling scene run by our engine (assets/demo/bottling.replay.json,
 * written by `cargo run -p synapse-engine --example export_demo`) and its description
 * (assets/demo/bottling.cell.json, a `cell_snapshot` message). No network, no hardware.
 */
class DemoCell(replayJson: String, snapshotJson: String) {
    val replay: Replay = ProtocolJson.decodeFromString(Replay.serializer(), replayJson)
    val snapshot: Message = parseMessage(snapshotJson)

    init {
        require(snapshot.type == Type.CellSnapshot) { "the demo description must be a cell_snapshot" }
    }

    /** Length of one loop of the demo. */
    val loopNs: Long = (replay.events.maxOfOrNull { it.tNS } ?: 0L) + 1_000_000_000L

    /** A model with every event of the replay. */
    fun model(): CellModel {
        val m = CellModel(replay.header.cell)
        m.description = snapshot.description
        for (e in replay.events) m.add(e.name, Point(e.tNS, parseRendered(e.value), Quality.Good))
        return m
    }
}
