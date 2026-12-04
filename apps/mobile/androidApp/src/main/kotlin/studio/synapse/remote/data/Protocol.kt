package studio.synapse.remote.data

import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.booleanOrNull
import kotlinx.serialization.json.doubleOrNull
import studio.synapse.remote.protocol.Message

/**
 * JSON settings of the relay protocol (spec/protocols/relay.md): optional fields are
 * omitted, unknown fields are ignored (additive evolution).
 */
val ProtocolJson = Json {
    ignoreUnknownKeys = true
    explicitNulls = false
    encodeDefaults = false
}

fun parseMessage(text: String): Message = ProtocolJson.decodeFromString(Message.serializer(), text)

fun encodeMessage(m: Message): String = ProtocolJson.encodeToString(Message.serializer(), m)

/** A signal value as the app shows it: boolean, number or text. */
sealed interface SignalValue {
    data class Bool(val on: Boolean) : SignalValue
    data class Number(val value: Double) : SignalValue
    data class Text(val text: String) : SignalValue
}

/** Protocol values are JSON booleans, numbers or strings. */
fun JsonElement.toSignalValue(): SignalValue {
    val p = this as? JsonPrimitive ?: return SignalValue.Text(toString())
    if (!p.isString) {
        p.booleanOrNull?.let { return SignalValue.Bool(it) }
        p.doubleOrNull?.let { return SignalValue.Number(it) }
    }
    return SignalValue.Text(p.content)
}

/** Trace and replay values are rendered text ("true", "42", "auto"). */
fun parseRendered(text: String?): SignalValue = when (text) {
    null -> SignalValue.Text("")
    "true" -> SignalValue.Bool(true)
    "false" -> SignalValue.Bool(false)
    else -> text.toDoubleOrNull()?.let { SignalValue.Number(it) } ?: SignalValue.Text(text)
}
