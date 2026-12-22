package com.astra.assistant.ui.components

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.drawscope.Stroke
import com.astra.assistant.ui.theme.AstraCyan
import com.astra.assistant.ui.theme.AstraGold
import com.astra.assistant.ui.theme.AstraObsidian
import kotlin.math.cos
import kotlin.math.sin

/**
 * Arrière-plan géométrique Afro-tech sobre et fluide sur mobile.
 */
@Composable
fun AstraBackground(modifier: Modifier = Modifier) {
    Box(
        modifier = modifier
            .fillMaxSize()
            .background(AstraObsidian),
    ) {
        Canvas(modifier = Modifier.fillMaxSize()) {
            val w = size.width
            val h = size.height

            // Halos atmosphériques doux
            drawCircle(
                brush = Brush.radialGradient(
                    colors = listOf(AstraCyan.copy(alpha = 0.09f), Color.Transparent),
                    center = Offset(w * 0.5f, h * 0.34f),
                    radius = w * 0.78f,
                ),
                radius = w * 0.78f,
                center = Offset(w * 0.5f, h * 0.34f),
            )
            drawCircle(
                brush = Brush.radialGradient(
                    colors = listOf(AstraGold.copy(alpha = 0.06f), Color.Transparent),
                    center = Offset(w * 0.5f, h * 0.88f),
                    radius = w * 0.65f,
                ),
                radius = w * 0.65f,
                center = Offset(w * 0.5f, h * 0.88f),
            )

            // Motifs losanges & hexagones légers inspirés des gravures d'atelier gabonaises
            val hexR = w * 0.14f
            val stepX = hexR * 1.75f
            val stepY = hexR * 1.52f
            var row = 0
            var y = -hexR
            while (y < h + hexR) {
                val offsetX = if (row % 2 == 0) 0f else stepX * 0.5f
                var x = -hexR + offsetX
                while (x < w + hexR) {
                    val path = Path()
                    for (k in 0..5) {
                        val angle = Math.toRadians((60 * k - 30).toDouble())
                        val px = x + hexR * 0.92f * cos(angle).toFloat()
                        val py = y + hexR * 0.92f * sin(angle).toFloat()
                        if (k == 0) path.moveTo(px, py) else path.lineTo(px, py)
                    }
                    path.close()
                    drawPath(
                        path = path,
                        color = AstraCyan.copy(alpha = 0.045f),
                        style = Stroke(width = 1f),
                    )
                    x += stepX
                }
                y += stepY
                row += 1
            }

            // Fines lignes de visée latérales or royal
            drawLine(
                color = AstraGold.copy(alpha = 0.16f),
                start = Offset(w * 0.06f, h * 0.12f),
                end = Offset(w * 0.06f, h * 0.88f),
                strokeWidth = 1f,
            )
            drawLine(
                color = AstraGold.copy(alpha = 0.16f),
                start = Offset(w * 0.94f, h * 0.12f),
                end = Offset(w * 0.94f, h * 0.88f),
                strokeWidth = 1f,
            )
        }
    }
}
