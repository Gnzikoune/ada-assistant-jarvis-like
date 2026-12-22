package com.astra.assistant.ui.components

import android.graphics.Bitmap
import android.graphics.BitmapFactory
import androidx.compose.animation.core.LinearEasing
import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.tween
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.size
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.clipPath
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.IntSize
import androidx.compose.ui.unit.dp
import com.astra.assistant.R
import com.astra.assistant.data.LiveStatus
import com.astra.assistant.ui.theme.AstraCyan
import com.astra.assistant.ui.theme.AstraCrimson
import com.astra.assistant.ui.theme.AstraEmerald
import com.astra.assistant.ui.theme.AstraGold
import kotlin.math.cos
import kotlin.math.min
import kotlin.math.roundToInt
import kotlin.math.sin

/**
 * Noyau holographique central d'Astra avec son portrait Pierre de Mbigou
 * recadré avec dignité sur le visage, les tresses et les scarifications.
 */
@Composable
fun AstraOrb(
    status: LiveStatus,
    energy: Float,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val context = LocalContext.current
    val portraitBitmap = remember {
        val decoded = BitmapFactory.decodeResource(context.resources, R.drawable.astra_mbigou)
        if (decoded != null) {
            // Recadrage normalisé fidèle au web (x=0.28, y=0.05, w=0.40, h=0.30).
            val sx = (decoded.width * 0.28f).roundToInt().coerceIn(0, decoded.width - 1)
            val sy = (decoded.height * 0.05f).roundToInt().coerceIn(0, decoded.height - 1)
            val sw = (decoded.width * 0.40f).roundToInt().coerceAtMost(decoded.width - sx)
            val sh = (decoded.height * 0.30f).roundToInt().coerceAtMost(decoded.height - sy)
            val crop = Bitmap.createBitmap(decoded, sx, sy, sw.coerceAtLeast(1), sh.coerceAtLeast(1))
            crop.asImageBitmap()
        } else {
            null
        }
    }

    val transition = rememberInfiniteTransition(label = "astra_orb")
    val spinFast by transition.animateFloat(
        initialValue = 0f,
        targetValue = 360f,
        animationSpec = infiniteRepeatable(tween(14000, easing = LinearEasing)),
        label = "spin_fast",
    )
    val spinSlow by transition.animateFloat(
        initialValue = 360f,
        targetValue = 0f,
        animationSpec = infiniteRepeatable(tween(24000, easing = LinearEasing)),
        label = "spin_slow",
    )
    val pulse by transition.animateFloat(
        initialValue = 0.94f,
        targetValue = 1.06f,
        animationSpec = infiniteRepeatable(tween(2200), RepeatMode.Reverse),
        label = "pulse",
    )

    val accent = when (status) {
        LiveStatus.LISTENING -> AstraEmerald
        LiveStatus.SPEAKING -> AstraCyan
        LiveStatus.THINKING, LiveStatus.CONNECTING -> AstraGold
        LiveStatus.ERROR -> AstraCrimson
        LiveStatus.DISCONNECTED -> AstraCyan
    }

    Box(
        modifier = modifier
            .size(250.dp)
            .clickable(
                interactionSource = remember { MutableInteractionSource() },
                indication = null,
                onClick = onClick,
            ),
        contentAlignment = Alignment.Center,
    ) {
        Canvas(modifier = Modifier.fillMaxSize()) {
            val center = Offset(size.width / 2f, size.height / 2f)
            val maxR = min(size.width, size.height) / 2f
            val activeEnergy = energy.coerceIn(0f, 1f)
            val coreR = maxR * 0.57f * (1f + activeEnergy * 0.05f)

            // Halo externe réactif à la voix
            drawCircle(
                brush = Brush.radialGradient(
                    colors = listOf(
                        accent.copy(alpha = 0.30f + activeEnergy * 0.25f),
                        accent.copy(alpha = 0.06f),
                        Color.Transparent,
                    ),
                    center = center,
                    radius = maxR * pulse,
                ),
                radius = maxR * pulse,
                center = center,
            )

            // Anneau externe segmenté or royal
            val outerR = maxR * 0.90f
            drawArc(
                color = AstraGold.copy(alpha = 0.65f),
                startAngle = spinSlow,
                sweepAngle = 72f,
                useCenter = false,
                topLeft = Offset(center.x - outerR, center.y - outerR),
                size = Size(outerR * 2, outerR * 2),
                style = Stroke(width = 2.5f, cap = StrokeCap.Round),
            )
            drawArc(
                color = AstraGold.copy(alpha = 0.45f),
                startAngle = spinSlow + 180f,
                sweepAngle = 60f,
                useCenter = false,
                topLeft = Offset(center.x - outerR, center.y - outerR),
                size = Size(outerR * 2, outerR * 2),
                style = Stroke(width = 2.5f, cap = StrokeCap.Round),
            )

            // Anneau médian télémétrique
            val midR = maxR * 0.77f
            drawArc(
                color = accent.copy(alpha = 0.85f),
                startAngle = spinFast,
                sweepAngle = 110f,
                useCenter = false,
                topLeft = Offset(center.x - midR, center.y - midR),
                size = Size(midR * 2, midR * 2),
                style = Stroke(width = 3.5f, cap = StrokeCap.Round),
            )
            drawArc(
                color = accent.copy(alpha = 0.4f),
                startAngle = spinFast + 150f,
                sweepAngle = 80f,
                useCenter = false,
                topLeft = Offset(center.x - midR, center.y - midR),
                size = Size(midR * 2, midR * 2),
                style = Stroke(width = 2.5f, cap = StrokeCap.Round),
            )

            // Graduations vernier
            val tickCount = 36
            for (i in 0 until tickCount) {
                val angle = Math.toRadians((i * (360.0 / tickCount)) + spinSlow * 0.15)
                val inner = maxR * if (i % 3 == 0) 0.66f else 0.70f
                val outer = maxR * 0.73f
                drawLine(
                    color = if (i % 3 == 0) AstraGold.copy(alpha = 0.55f) else accent.copy(alpha = 0.30f),
                    start = Offset(
                        center.x + inner * cos(angle).toFloat(),
                        center.y + inner * sin(angle).toFloat(),
                    ),
                    end = Offset(
                        center.x + outer * cos(angle).toFloat(),
                        center.y + outer * sin(angle).toFloat(),
                    ),
                    strokeWidth = if (i % 3 == 0) 2f else 1f,
                )
            }

            // Lentille centrale + portrait Pierre de Mbigou
            val lensPath = Path().apply {
                addOval(
                    androidx.compose.ui.geometry.Rect(
                        left = center.x - coreR,
                        top = center.y - coreR,
                        right = center.x + coreR,
                        bottom = center.y + coreR,
                    ),
                )
            }
            clipPath(lensPath) {
                if (portraitBitmap != null) {
                    val dstSize = (coreR * 2f).roundToInt()
                    drawImage(
                        image = portraitBitmap,
                        srcOffset = IntOffset.Zero,
                        srcSize = IntSize(portraitBitmap.width, portraitBitmap.height),
                        dstOffset = IntOffset(
                            (center.x - coreR).roundToInt(),
                            (center.y - coreR).roundToInt(),
                        ),
                        dstSize = IntSize(dstSize, dstSize),
                        alpha = if (status == LiveStatus.DISCONNECTED) 0.72f else 0.92f,
                    )
                }
                // Voile holographique subtil
                drawCircle(
                    brush = Brush.radialGradient(
                        colors = listOf(
                            Color.Transparent,
                            Color(0xFF050A12).copy(alpha = 0.35f),
                            accent.copy(alpha = 0.25f),
                        ),
                        center = center,
                        radius = coreR,
                    ),
                    radius = coreR,
                    center = center,
                )
            }

            // Cerclage de la lentille
            drawCircle(
                color = accent,
                radius = coreR,
                center = center,
                style = Stroke(width = 3f + activeEnergy * 4f),
            )
        }
    }
}
