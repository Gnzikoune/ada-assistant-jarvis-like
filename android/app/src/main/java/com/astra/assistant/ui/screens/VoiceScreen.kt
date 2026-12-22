package com.astra.assistant.ui.screens

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.Send
import androidx.compose.material.icons.rounded.Mic
import androidx.compose.material.icons.rounded.MicOff
import androidx.compose.material.icons.rounded.Stop
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.OutlinedTextFieldDefaults
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.astra.assistant.data.ChatEntry
import com.astra.assistant.data.LiveStatus
import com.astra.assistant.ui.components.AstraOrb
import com.astra.assistant.ui.theme.AstraBorder
import com.astra.assistant.ui.theme.AstraCrimson
import com.astra.assistant.ui.theme.AstraCyan
import com.astra.assistant.ui.theme.AstraEmerald
import com.astra.assistant.ui.theme.AstraGold
import com.astra.assistant.ui.theme.AstraObsidian
import com.astra.assistant.ui.theme.AstraSurface
import com.astra.assistant.ui.theme.AstraSurfaceHigh
import com.astra.assistant.ui.theme.AstraTextMuted
import com.astra.assistant.ui.theme.AstraTextPrimary

@Composable
fun VoiceScreen(
    status: LiveStatus,
    muted: Boolean,
    energy: Float,
    inputTranscript: String,
    outputTranscript: String,
    messages: List<ChatEntry>,
    error: String?,
    onToggleConnection: () -> Unit,
    onToggleMute: () -> Unit,
    onSendText: (String) -> Unit,
) {
    var draft by remember { mutableStateOf("") }

    val isActive = status == LiveStatus.CONNECTING ||
        status == LiveStatus.LISTENING ||
        status == LiveStatus.SPEAKING ||
        status == LiveStatus.THINKING

    val statusLabel = when (status) {
        LiveStatus.DISCONNECTED -> "Appuyez sur Astra pour démarrer la discussion"
        LiveStatus.CONNECTING -> "Connexion en cours…"
        LiveStatus.LISTENING -> if (muted) "Microphone coupé" else "À votre écoute…"
        LiveStatus.SPEAKING -> "Astra vous répond…"
        LiveStatus.THINKING -> "Astra réfléchit…"
        LiveStatus.ERROR -> "Connexion interrompue"
    }

    val statusColor = when (status) {
        LiveStatus.LISTENING -> AstraEmerald
        LiveStatus.SPEAKING -> AstraCyan
        LiveStatus.CONNECTING, LiveStatus.THINKING -> AstraGold
        LiveStatus.ERROR -> AstraCrimson
        LiveStatus.DISCONNECTED -> AstraTextMuted
    }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .padding(horizontal = 16.dp, vertical = 12.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        Text(
            text = "ASTRA",
            color = AstraCyan,
            fontSize = 18.sp,
            fontWeight = FontWeight.Bold,
            letterSpacing = 5.sp,
        )
        Text(
            text = statusLabel,
            color = statusColor,
            fontSize = 13.sp,
            textAlign = TextAlign.Center,
            modifier = Modifier.padding(top = 4.dp),
        )

        Spacer(modifier = Modifier.height(6.dp))

        AstraOrb(
            status = status,
            energy = energy,
            onClick = onToggleConnection,
        )

        if (!error.isNullOrBlank()) {
            Surface(
                color = AstraCrimson.copy(alpha = 0.14f),
                border = BorderStroke(1.dp, AstraCrimson.copy(alpha = 0.45f)),
                shape = RoundedCornerShape(12.dp),
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(bottom = 8.dp),
            ) {
                Text(
                    text = error,
                    color = AstraTextPrimary,
                    fontSize = 12.sp,
                    textAlign = TextAlign.Center,
                    modifier = Modifier.padding(10.dp),
                )
            }
        }

        // Boutons vocaux directs
        Row(
            horizontalArrangement = Arrangement.spacedBy(12.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Button(
                onClick = onToggleConnection,
                colors = ButtonDefaults.buttonColors(
                    containerColor = if (isActive) AstraCrimson else AstraCyan,
                    contentColor = if (isActive) AstraTextPrimary else AstraObsidian,
                ),
                shape = RoundedCornerShape(14.dp),
            ) {
                Icon(
                    imageVector = if (isActive) Icons.Rounded.Stop else Icons.Rounded.Mic,
                    contentDescription = null,
                    modifier = Modifier.size(18.dp),
                )
                Spacer(modifier = Modifier.width(6.dp))
                Text(if (isActive) "Terminer" else "Parler")
            }

            if (isActive) {
                OutlinedButton(
                    onClick = onToggleMute,
                    border = BorderStroke(1.dp, if (muted) AstraGold else AstraBorder),
                    shape = RoundedCornerShape(14.dp),
                ) {
                    Icon(
                        imageVector = if (muted) Icons.Rounded.MicOff else Icons.Rounded.Mic,
                        contentDescription = null,
                        tint = if (muted) AstraGold else AstraTextPrimary,
                        modifier = Modifier.size(18.dp),
                    )
                    Spacer(modifier = Modifier.width(6.dp))
                    Text(
                        text = if (muted) "Micro coupé" else "Couper",
                        color = if (muted) AstraGold else AstraTextPrimary,
                    )
                }
            }
        }

        Spacer(modifier = Modifier.height(10.dp))

        // Transcription en direct + historique compact
        Surface(
            color = AstraSurface.copy(alpha = 0.90f),
            border = BorderStroke(1.dp, AstraBorder),
            shape = RoundedCornerShape(16.dp),
            modifier = Modifier
                .weight(1f)
                .fillMaxWidth(),
        ) {
            LazyColumn(
                modifier = Modifier
                    .fillMaxSize()
                    .padding(12.dp),
                verticalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                items(messages, key = { it.id }) { msg ->
                    val isUser = msg.role == "user"
                    Surface(
                        color = if (isUser) AstraSurfaceHigh else AstraCyan.copy(alpha = 0.10f),
                        shape = RoundedCornerShape(12.dp),
                        modifier = Modifier.fillMaxWidth(),
                    ) {
                        Column(modifier = Modifier.padding(10.dp)) {
                            Text(
                                text = if (isUser) "Vous" else "Astra",
                                color = if (isUser) AstraGold else AstraCyan,
                                fontSize = 11.sp,
                                fontWeight = FontWeight.SemiBold,
                            )
                            Text(
                                text = msg.text,
                                color = AstraTextPrimary,
                                fontSize = 13.sp,
                            )
                        }
                    }
                }
                if (inputTranscript.isNotBlank()) {
                    item {
                        Text(
                            text = "Vous : $inputTranscript",
                            color = AstraGold.copy(alpha = 0.9f),
                            fontSize = 13.sp,
                        )
                    }
                }
                if (outputTranscript.isNotBlank()) {
                    item {
                        Text(
                            text = "Astra : $outputTranscript",
                            color = AstraCyan.copy(alpha = 0.95f),
                            fontSize = 13.sp,
                        )
                    }
                }
            }
        }

        // Envoi texte en direct (actif quand la session est ouverte)
        if (isActive && status != LiveStatus.CONNECTING) {
            Spacer(modifier = Modifier.height(8.dp))
            Row(
                verticalAlignment = Alignment.CenterVertically,
                modifier = Modifier.fillMaxWidth(),
            ) {
                OutlinedTextField(
                    value = draft,
                    onValueChange = { draft = it },
                    placeholder = { Text("Écrire un message à Astra…", fontSize = 13.sp) },
                    singleLine = true,
                    colors = OutlinedTextFieldDefaults.colors(
                        focusedBorderColor = AstraCyan,
                        unfocusedBorderColor = AstraBorder,
                        focusedTextColor = AstraTextPrimary,
                        unfocusedTextColor = AstraTextPrimary,
                    ),
                    modifier = Modifier.weight(1f),
                )
                IconButton(
                    onClick = {
                        if (draft.isNotBlank()) {
                            onSendText(draft)
                            draft = ""
                        }
                    },
                ) {
                    Icon(
                        imageVector = Icons.AutoMirrored.Rounded.Send,
                        contentDescription = "Envoyer",
                        tint = AstraCyan,
                    )
                }
            }
        }
    }
}
