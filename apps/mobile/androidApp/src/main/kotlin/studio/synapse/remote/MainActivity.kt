package studio.synapse.remote

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import studio.synapse.remote.ui.App

/** SYNAPSE Remote: watch a cell, its telemetry and a supplementary E-STOP (roadmap G8). */
class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()
        setContent { App(applicationContext) }
    }
}
