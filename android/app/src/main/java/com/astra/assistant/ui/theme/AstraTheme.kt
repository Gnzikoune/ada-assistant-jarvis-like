package com.astra.assistant.ui.theme

import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.darkColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Color

val AstraObsidian = Color(0xFF050A12)
val AstraSurface = Color(0xFF0B1524)
val AstraSurfaceHigh = Color(0xFF102033)
val AstraBorder = Color(0xFF1C3550)
val AstraCyan = Color(0xFF00E5FF)
val AstraGold = Color(0xFFEAB308)
val AstraEmerald = Color(0xFF10B981)
val AstraCrimson = Color(0xFFEF4444)
val AstraTextPrimary = Color(0xFFF1F5F9)
val AstraTextMuted = Color(0xFF94A3B8)

private val AstraDarkScheme = darkColorScheme(
    primary = AstraCyan,
    onPrimary = AstraObsidian,
    secondary = AstraGold,
    onSecondary = AstraObsidian,
    tertiary = AstraEmerald,
    background = AstraObsidian,
    onBackground = AstraTextPrimary,
    surface = AstraSurface,
    onSurface = AstraTextPrimary,
    surfaceVariant = AstraSurfaceHigh,
    onSurfaceVariant = AstraTextMuted,
    outline = AstraBorder,
    error = AstraCrimson,
    onError = Color.White,
)

@Composable
fun AstraTheme(content: @Composable () -> Unit) {
    MaterialTheme(
        colorScheme = AstraDarkScheme,
        content = content,
    )
}
