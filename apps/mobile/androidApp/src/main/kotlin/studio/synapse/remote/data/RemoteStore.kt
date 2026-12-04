package studio.synapse.remote.data

import studio.synapse.remote.protocol.Message
import studio.synapse.remote.protocol.MessageDevice
import studio.synapse.remote.protocol.Quality
import studio.synapse.remote.protocol.State
import studio.synapse.remote.protocol.Type

/**
 * Applies protocol messages to the cell model and the E-STOP model. Pure Kotlin: the
 * demo player and the relay client feed it the same messages.
 */
class RemoteStore(cell: String) {
    var model = CellModel(cell)
        private set
    val estop = EstopModel()
    /** Simulated time of the last message, the "now" of the screens. */
    var nowNs = 0L
        private set
    var lastError: String? = null
        private set

    fun reset(m: CellModel) {
        model = m
        nowNs = 0
    }

    fun setNow(tNs: Long) {
        nowNs = tNs
    }

    fun apply(m: Message) {
        when (m.type) {
            Type.CellSnapshot -> model.description = m.description
            Type.Telemetry -> m.samples.orEmpty().forEach {
                model.add(it.id, Point(it.tNS, it.value.toSignalValue(), it.quality))
                nowNs = maxOf(nowNs, it.tNS)
            }
            Type.Trace, Type.ReplayEvents -> m.events.orEmpty().forEach {
                if (it.kind.value == "FAULT") model.faults.add(it.tNS to it.name)
                model.add(it.name, Point(it.tNS, parseRendered(it.value), Quality.Good))
                nowNs = maxOf(nowNs, it.tNS)
            }
            Type.DeploymentStatus -> m.devices.orEmpty().forEach { d: MessageDevice ->
                model.devices[d.device] = d
                if (!d.online && model.devices.values.none { it.online }) estop.onDaemonOffline()
            }
            Type.EstopState -> estop.onReported(m.state ?: State.Unknown, m.id?.let { (it as? kotlinx.serialization.json.JsonPrimitive)?.content })
            Type.Error -> lastError = listOfNotNull(m.code?.value, m.message).joinToString(": ")
            else -> Unit
        }
    }
}
