package studio.synapse.remote.ui

import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.graphics.Color
import studio.synapse.remote.data.SignalState

/** The design tokens of the current theme, for colours Material does not name. */
val LocalTokens = staticCompositionLocalOf { DarkTokens }

enum class ThemeChoice { SYSTEM, DARK, LIGHT }

@Composable
fun SynapseTheme(choice: ThemeChoice, content: @Composable () -> Unit) {
    val dark = when (choice) {
        ThemeChoice.SYSTEM -> isSystemInDarkTheme()
        ThemeChoice.DARK -> true
        ThemeChoice.LIGHT -> false
    }
    val t = if (dark) DarkTokens else LightTokens
    val scheme = if (dark) {
        darkColorScheme(
            primary = t.accentDefault, onPrimary = t.bgApp, background = t.bgApp, onBackground = t.textPrimary,
            surface = t.bgPanel, onSurface = t.textPrimary, surfaceVariant = t.bgRaised, onSurfaceVariant = t.textSecondary,
            outline = t.borderDefault, error = t.statusError,
        )
    } else {
        lightColorScheme(
            primary = t.accentDefault, onPrimary = t.bgPanel, background = t.bgApp, onBackground = t.textPrimary,
            surface = t.bgPanel, onSurface = t.textPrimary, surfaceVariant = t.bgRaised, onSurfaceVariant = t.textSecondary,
            outline = t.borderDefault, error = t.statusError,
        )
    }
    androidx.compose.runtime.CompositionLocalProvider(LocalTokens provides t) {
        MaterialTheme(colorScheme = scheme, content = content)
    }
}

/** Colour of a signal state (always shown together with its icon and word). */
fun Tokens.signal(s: SignalState): Color = when (s) {
    SignalState.ON -> signalOn
    SignalState.OFF -> signalOff
    SignalState.FAULT -> signalFault
    SignalState.FORCED -> signalForced
    SignalState.UNKNOWN -> signalUnknown
}

/** Colour of a device kind (from the cell description). */
fun Tokens.device(kind: String): Color = when {
    kind.contains("mcu") -> deviceMcu
    kind.contains("plc") -> devicePlc
    kind.contains("fpga") -> deviceFpga
    kind.contains("robot") -> deviceRobot
    else -> deviceHost
}

/** Icons by meaning, as in the design system's outline set (text glyphs for now). */
fun icon(s: SignalState): String = when (s) {
    SignalState.ON -> "✓"
    SignalState.OFF -> "○"
    SignalState.FAULT -> "△"
    SignalState.FORCED -> "🔒"
    SignalState.UNKNOWN -> "?"
}
