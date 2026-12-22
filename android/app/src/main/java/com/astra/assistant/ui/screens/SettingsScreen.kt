package com.astra.assistant.ui.screens

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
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
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.astra.assistant.data.QuotaStatus
import com.astra.assistant.ui.theme.AstraBorder
import com.astra.assistant.ui.theme.AstraCrimson
import com.astra.assistant.ui.theme.AstraCyan
import com.astra.assistant.ui.theme.AstraGold
import com.astra.assistant.ui.theme.AstraObsidian
import com.astra.assistant.ui.theme.AstraSurface
import com.astra.assistant.ui.theme.AstraTextMuted
import com.astra.assistant.ui.theme.AstraTextPrimary

@Composable
fun SettingsScreen(
    serverUrl: String,
    quota: QuotaStatus?,
    onSaveServerUrl: (String) -> Unit,
    onLogout: () -> Unit,
) {
    var urlDraft by remember(serverUrl) { mutableStateOf(serverUrl) }
    var savedBanner by remember { mutableStateOf(false) }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .verticalScroll(rememberScrollState())
            .padding(16.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        Text(
            text = "Réglages",
            color = AstraCyan,
            fontSize = 20.sp,
            fontWeight = FontWeight.Bold,
        )

        Surface(
            color = AstraSurface.copy(alpha = 0.94f),
            border = BorderStroke(1.dp, AstraBorder),
            shape = RoundedCornerShape(16.dp),
            modifier = Modifier.fillMaxWidth(),
        ) {
            Column(modifier = Modifier.padding(14.dp)) {
                Text(
                    text = "Serveur Astra",
                    color = AstraGold,
                    fontSize = 14.sp,
                    fontWeight = FontWeight.SemiBold,
                )
                Spacer(modifier = Modifier.height(8.dp))
                OutlinedTextField(
                    value = urlDraft,
                    onValueChange = {
                        urlDraft = it
                        savedBanner = false
                    },
                    label = { Text("URL HTTPS (ex. Render)") },
                    singleLine = true,
                    colors = OutlinedTextFieldDefaults.colors(
                        focusedBorderColor = AstraCyan,
                        unfocusedBorderColor = AstraBorder,
                        focusedTextColor = AstraTextPrimary,
                        unfocusedTextColor = AstraTextPrimary,
                    ),
                    modifier = Modifier.fillMaxWidth(),
                )
                Spacer(modifier = Modifier.height(10.dp))
                Button(
                    onClick = {
                        onSaveServerUrl(urlDraft.trim())
                        savedBanner = true
                    },
                    colors = ButtonDefaults.buttonColors(
                        containerColor = AstraCyan,
                        contentColor = AstraObsidian,
                    ),
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    Text(if (savedBanner) "Adresse enregistrée" else "Enregistrer l’adresse")
                }
            }
        }

        if (quota != null) {
            Surface(
                color = AstraSurface.copy(alpha = 0.94f),
                border = BorderStroke(1.dp, AstraBorder),
                shape = RoundedCornerShape(16.dp),
                modifier = Modifier.fillMaxWidth(),
            ) {
                Column(modifier = Modifier.padding(14.dp)) {
                    Text(
                        text = "Quota journalier (${quota.date})",
                        color = AstraGold,
                        fontSize = 14.sp,
                        fontWeight = FontWeight.SemiBold,
                    )
                    Spacer(modifier = Modifier.height(6.dp))
                    Text(
                        text = "${quota.dailyUsed} / ${quota.dailyLimit} requêtes utilisées (${quota.remaining} restantes)",
                        color = AstraTextPrimary,
                        fontSize = 13.sp,
                    )
                    Text(
                        text = "Sessions vocales aujourd’hui : ${quota.liveSessionsToday}",
                        color = AstraTextMuted,
                        fontSize = 12.sp,
                    )
                }
            }
        }

        OutlinedButton(
            onClick = onLogout,
            border = BorderStroke(1.dp, AstraCrimson.copy(alpha = 0.6f)),
            modifier = Modifier.fillMaxWidth(),
        ) {
            Text("Verrouiller / Se déconnecter", color = AstraCrimson)
        }
    }
}
