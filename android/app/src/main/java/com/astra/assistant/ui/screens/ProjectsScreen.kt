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
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Add
import androidx.compose.material.icons.rounded.Delete
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Checkbox
import androidx.compose.material3.CircularProgressIndicator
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
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.astra.assistant.data.ClarificationItem
import com.astra.assistant.data.ProjectRecord
import com.astra.assistant.ui.theme.AstraBorder
import com.astra.assistant.ui.theme.AstraCrimson
import com.astra.assistant.ui.theme.AstraCyan
import com.astra.assistant.ui.theme.AstraGold
import com.astra.assistant.ui.theme.AstraObsidian
import com.astra.assistant.ui.theme.AstraSurface
import com.astra.assistant.ui.theme.AstraTextMuted
import com.astra.assistant.ui.theme.AstraTextPrimary

@Composable
fun ProjectsScreen(
    projects: List<ProjectRecord>,
    busy: Boolean,
    errorMessage: String?,
    pendingIdea: String,
    clarifications: List<ClarificationItem>,
    onStartClarify: (String) -> Unit,
    onGeneratePlan: (String, List<ClarificationItem>) -> Unit,
    onCancelDraft: () -> Unit,
    onToggleTask: (projectId: String, taskId: String) -> Unit,
    onDeleteProject: (projectId: String) -> Unit,
) {
    var ideaText by remember { mutableStateOf("") }
    var answers by remember(clarifications) { mutableStateOf(clarifications) }

    LazyColumn(
        modifier = Modifier
            .fillMaxSize()
            .padding(16.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        item {
            Text(
                text = "Projets d’atelier",
                color = AstraCyan,
                fontSize = 20.sp,
                fontWeight = FontWeight.Bold,
            )
        }

        // Création assistée par Astra
        item {
            Surface(
                color = AstraSurface.copy(alpha = 0.94f),
                border = BorderStroke(1.dp, AstraBorder),
                shape = RoundedCornerShape(16.dp),
                modifier = Modifier.fillMaxWidth(),
            ) {
                Column(modifier = Modifier.padding(14.dp)) {
                    if (answers.isEmpty()) {
                        OutlinedTextField(
                            value = ideaText,
                            onValueChange = { ideaText = it },
                            label = { Text("Décrivez votre nouveau projet") },
                            minLines = 2,
                            maxLines = 4,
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
                            onClick = { onStartClarify(ideaText.trim()) },
                            enabled = !busy && ideaText.trim().length >= 4,
                            colors = ButtonDefaults.buttonColors(
                                containerColor = AstraCyan,
                                contentColor = AstraObsidian,
                            ),
                            shape = RoundedCornerShape(12.dp),
                            modifier = Modifier.fillMaxWidth(),
                        ) {
                            if (busy) {
                                CircularProgressIndicator(
                                    color = AstraObsidian,
                                    strokeWidth = 2.dp,
                                    modifier = Modifier.size(18.dp),
                                )
                            } else {
                                Icon(Icons.Rounded.Add, contentDescription = null)
                                Text("  Planifier avec Astra")
                            }
                        }
                    } else {
                        Text(
                            text = "Questions rapides pour affiner le plan :",
                            color = AstraGold,
                            fontSize = 13.sp,
                            fontWeight = FontWeight.SemiBold,
                        )
                        Spacer(modifier = Modifier.height(8.dp))
                        answers.forEachIndexed { idx, q ->
                            OutlinedTextField(
                                value = q.answer,
                                onValueChange = { valText ->
                                    answers = answers.toMutableList().also {
                                        it[idx] = q.copy(answer = valText)
                                    }
                                },
                                label = { Text(q.question, fontSize = 12.sp) },
                                placeholder = { Text(q.suggestion, fontSize = 12.sp) },
                                colors = OutlinedTextFieldDefaults.colors(
                                    focusedBorderColor = AstraGold,
                                    unfocusedBorderColor = AstraBorder,
                                    focusedTextColor = AstraTextPrimary,
                                    unfocusedTextColor = AstraTextPrimary,
                                ),
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .padding(bottom = 8.dp),
                            )
                        }
                        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            OutlinedButton(
                                onClick = {
                                    onCancelDraft()
                                    ideaText = ""
                                },
                                modifier = Modifier.weight(1f),
                            ) {
                                Text("Annuler", color = AstraTextMuted)
                            }
                            Button(
                                onClick = {
                                    onGeneratePlan(pendingIdea, answers)
                                    ideaText = ""
                                },
                                enabled = !busy,
                                colors = ButtonDefaults.buttonColors(
                                    containerColor = AstraCyan,
                                    contentColor = AstraObsidian,
                                ),
                                modifier = Modifier.weight(1f),
                            ) {
                                if (busy) {
                                    CircularProgressIndicator(
                                        color = AstraObsidian,
                                        strokeWidth = 2.dp,
                                        modifier = Modifier.size(18.dp),
                                    )
                                } else {
                                    Text("Générer")
                                }
                            }
                        }
                    }
                    if (!errorMessage.isNullOrBlank()) {
                        Spacer(modifier = Modifier.height(8.dp))
                        Text(errorMessage, color = AstraCrimson, fontSize = 12.sp)
                    }
                }
            }
        }

        if (projects.isEmpty()) {
            item {
                Text(
                    text = "Aucun projet enregistré pour le moment.",
                    color = AstraTextMuted,
                    fontSize = 13.sp,
                )
            }
        } else {
            items(projects, key = { it.id }) { proj ->
                Surface(
                    color = AstraSurface.copy(alpha = 0.94f),
                    border = BorderStroke(1.dp, AstraBorder),
                    shape = RoundedCornerShape(16.dp),
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    Column(modifier = Modifier.padding(14.dp)) {
                        Row(
                            verticalAlignment = Alignment.CenterVertically,
                            modifier = Modifier.fillMaxWidth(),
                        ) {
                            Column(modifier = Modifier.weight(1f)) {
                                Text(
                                    text = proj.title,
                                    color = AstraTextPrimary,
                                    fontSize = 16.sp,
                                    fontWeight = FontWeight.SemiBold,
                                )
                                if (proj.summary.isNotBlank()) {
                                    Text(
                                        text = proj.summary,
                                        color = AstraTextMuted,
                                        fontSize = 12.sp,
                                    )
                                }
                            }
                            IconButton(onClick = { onDeleteProject(proj.id) }) {
                                Icon(
                                    imageVector = Icons.Rounded.Delete,
                                    contentDescription = "Supprimer",
                                    tint = AstraCrimson.copy(alpha = 0.8f),
                                )
                            }
                        }

                        proj.phases.forEach { phase ->
                            Spacer(modifier = Modifier.height(8.dp))
                            Text(
                                text = "${phase.title} (${phase.estimatedDuration})",
                                color = AstraGold,
                                fontSize = 13.sp,
                                fontWeight = FontWeight.Medium,
                            )
                            phase.tasks.forEach { task ->
                                Row(verticalAlignment = Alignment.CenterVertically) {
                                    Checkbox(
                                        checked = task.done,
                                        onCheckedChange = { onToggleTask(proj.id, task.id) },
                                    )
                                    Text(
                                        text = task.text,
                                        color = if (task.done) AstraTextMuted else AstraTextPrimary,
                                        fontSize = 12.sp,
                                    )
                                }
                            }
                        }
                    }
                }
            }
        }
    }
}
