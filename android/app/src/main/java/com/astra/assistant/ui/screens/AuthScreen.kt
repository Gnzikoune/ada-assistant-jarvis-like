package com.astra.assistant.ui.screens

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Lock
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.OutlinedTextFieldDefaults
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.astra.assistant.ui.theme.AstraBorder
import com.astra.assistant.ui.theme.AstraCyan
import com.astra.assistant.ui.theme.AstraCrimson
import com.astra.assistant.ui.theme.AstraGold
import com.astra.assistant.ui.theme.AstraObsidian
import com.astra.assistant.ui.theme.AstraSurface
import com.astra.assistant.ui.theme.AstraTextMuted
import com.astra.assistant.ui.theme.AstraTextPrimary

@Composable
fun AuthScreen(
    serverUrl: String,
    needsSetup: Boolean,
    loading: Boolean,
    errorMessage: String?,
    onServerUrlChanged: (String) -> Unit,
    onRetryStatus: () -> Unit,
    onSubmitPasscode: (String) -> Unit,
) {
    var passcode by remember { mutableStateOf("") }
    var showServerField by remember { mutableStateOf(false) }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .verticalScroll(rememberScrollState())
            .padding(24.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.Center,
    ) {
        Surface(
            color = AstraSurface.copy(alpha = 0.94f),
            shape = RoundedCornerShape(24.dp),
            tonalElevation = 0.dp,
            border = androidx.compose.foundation.BorderStroke(1.dp, AstraBorder),
            modifier = Modifier.fillMaxWidth(),
        ) {
            Column(
                modifier = Modifier.padding(24.dp),
                horizontalAlignment = Alignment.CenterHorizontally,
            ) {
                Icon(
                    imageVector = Icons.Rounded.Lock,
                    contentDescription = null,
                    tint = AstraGold,
                    modifier = Modifier.size(36.dp),
                )
                Spacer(modifier = Modifier.height(12.dp))
                Text(
                    text = "ASTRA",
                    color = AstraCyan,
                    fontSize = 26.sp,
                    fontWeight = FontWeight.Bold,
                    letterSpacing = 4.sp,
                )
                Spacer(modifier = Modifier.height(6.dp))
                Text(
                    text = if (needsSetup) {
                        "Créez votre code d’accès personnel (6 caractères min.)"
                    } else {
                        "Saisissez votre code d’accès pour ouvrir l’atelier"
                    },
                    color = AstraTextMuted,
                    fontSize = 14.sp,
                    textAlign = TextAlign.Center,
                )

                Spacer(modifier = Modifier.height(20.dp))

                OutlinedTextField(
                    value = passcode,
                    onValueChange = { passcode = it },
                    label = { Text(if (needsSetup) "Nouveau code d’accès" else "Code d’accès") },
                    singleLine = true,
                    visualTransformation = PasswordVisualTransformation(),
                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Password),
                    colors = OutlinedTextFieldDefaults.colors(
                        focusedBorderColor = AstraCyan,
                        unfocusedBorderColor = AstraBorder,
                        focusedTextColor = AstraTextPrimary,
                        unfocusedTextColor = AstraTextPrimary,
                        focusedLabelColor = AstraCyan,
                        unfocusedLabelColor = AstraTextMuted,
                    ),
                    modifier = Modifier.fillMaxWidth(),
                )

                if (showServerField) {
                    Spacer(modifier = Modifier.height(12.dp))
                    OutlinedTextField(
                        value = serverUrl,
                        onValueChange = onServerUrlChanged,
                        label = { Text("Adresse du serveur Astra (HTTPS)") },
                        singleLine = true,
                        colors = OutlinedTextFieldDefaults.colors(
                            focusedBorderColor = AstraGold,
                            unfocusedBorderColor = AstraBorder,
                            focusedTextColor = AstraTextPrimary,
                            unfocusedTextColor = AstraTextPrimary,
                            focusedLabelColor = AstraGold,
                            unfocusedLabelColor = AstraTextMuted,
                        ),
                        modifier = Modifier.fillMaxWidth(),
                    )
                    TextButton(onClick = onRetryStatus) {
                        Text("Vérifier la connexion au serveur", color = AstraGold)
                    }
                }

                if (!errorMessage.isNullOrBlank()) {
                    Spacer(modifier = Modifier.height(12.dp))
                    Text(
                        text = errorMessage,
                        color = AstraCrimson,
                        fontSize = 13.sp,
                        textAlign = TextAlign.Center,
                    )
                }

                Spacer(modifier = Modifier.height(20.dp))

                Button(
                    onClick = { onSubmitPasscode(passcode) },
                    enabled = !loading && passcode.trim().length >= 6,
                    colors = ButtonDefaults.buttonColors(
                        containerColor = AstraCyan,
                        contentColor = AstraObsidian,
                    ),
                    shape = RoundedCornerShape(14.dp),
                    modifier = Modifier
                        .fillMaxWidth()
                        .height(50.dp),
                ) {
                    if (loading) {
                        CircularProgressIndicator(
                            color = AstraObsidian,
                            strokeWidth = 2.dp,
                            modifier = Modifier.size(20.dp),
                        )
                    } else {
                        Text(
                            text = if (needsSetup) "Configurer et entrer" else "Déverrouiller Astra",
                            fontWeight = FontWeight.SemiBold,
                        )
                    }
                }

                Spacer(modifier = Modifier.height(8.dp))
                TextButton(onClick = { showServerField = !showServerField }) {
                    Text(
                        text = if (showServerField) "Masquer l’adresse serveur" else "Serveur : ${serverUrl.removePrefix("https://").removePrefix("http://")}",
                        color = AstraTextMuted,
                        fontSize = 12.sp,
                    )
                }
            }
        }
    }
}
