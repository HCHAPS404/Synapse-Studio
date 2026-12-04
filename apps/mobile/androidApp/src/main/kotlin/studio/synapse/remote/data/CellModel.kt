package studio.synapse.remote.data

import studio.synapse.remote.protocol.Description
import studio.synapse.remote.protocol.MessageDevice
import studio.synapse.remote.protocol.Quality

/** The five signal states of the design system; each is shown with an icon and a word. */
enum class SignalState { ON, OFF, FAULT, FORCED, UNKNOWN }

/** One sample of a tag or signal. */
data class Point(val tNs: Long, val value: SignalValue, val quality: Quality)

/** Everything known about one cell, kept as a time series per tag. */
class CellModel(val cell: String) {
    var description: Description? = null
    val devices = linkedMapOf<String, MessageDevice>()
    private val series = sortedMapOf<String, MutableList<Point>>()
    val faults = mutableListOf<Pair<Long, String>>()
    val forced = mutableSetOf<String>()

    val tags: Set<String> get() = series.keys

    /** Adds a sample; samples of one tag are kept in time order. */
    fun add(id: String, p: Point) {
        val list = series.getOrPut(id) { mutableListOf() }
        val at = list.indexOfLast { it.tNs <= p.tNs } + 1
        list.add(at, p)
    }

    /** The last sample at or before `tNs`, or null. */
    fun at(id: String, tNs: Long): Point? {
        val list = series[id] ?: return null
        var lo = 0
        var hi = list.size - 1
        var found: Point? = null
        while (lo <= hi) {
            val mid = (lo + hi) / 2
            if (list[mid].tNs <= tNs) {
                found = list[mid]
                lo = mid + 1
            } else {
                hi = mid - 1
            }
        }
        return found
    }

    /** Numeric values of a tag in [tNs - windowNs, tNs], for the trend chart. */
    fun trend(id: String, tNs: Long, windowNs: Long): List<Pair<Long, Double>> {
        val list = series[id] ?: return emptyList()
        val from = tNs - windowNs
        val out = mutableListOf<Pair<Long, Double>>()
        at(id, from)?.let { p -> numeric(p.value)?.let { out.add(from to it) } }
        for (p in list) {
            if (p.tNs in (from + 1)..tNs) numeric(p.value)?.let { out.add(p.tNs to it) }
        }
        return out
    }

    /** State of a tag at `tNs` for the ON/OFF/FAULT/FORCED/UNKNOWN chip. */
    fun state(id: String, tNs: Long): SignalState {
        if (id in forced) return SignalState.FORCED
        val p = at(id, tNs) ?: return SignalState.UNKNOWN
        if (p.quality == Quality.Bad) return SignalState.FAULT
        return when (val v = p.value) {
            is SignalValue.Bool -> if (v.on) SignalState.ON else SignalState.OFF
            is SignalValue.Number -> if (v.value != 0.0) SignalState.ON else SignalState.OFF
            is SignalValue.Text -> SignalState.UNKNOWN
        }
    }

    /** Last time of any sample, the "now" of a replayed cell. */
    fun endNs(): Long = series.values.maxOfOrNull { it.lastOrNull()?.tNs ?: 0L } ?: 0L

    companion object {
        fun numeric(v: SignalValue): Double? = when (v) {
            is SignalValue.Number -> v.value
            is SignalValue.Bool -> if (v.on) 1.0 else 0.0
            is SignalValue.Text -> null
        }
    }
}
