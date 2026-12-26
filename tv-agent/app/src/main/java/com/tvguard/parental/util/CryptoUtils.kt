package com.tvguard.parental.util

import java.security.MessageDigest

object CryptoUtils {
    private const val SALT = "tvguard_tcl_v1_salt_2026"

    fun hashSecret(raw: String): String {
        val digest = MessageDigest.getInstance("SHA-256")
        val bytes = digest.digest("$SALT:${raw.trim()}".toByteArray(Charsets.UTF_8))
        return bytes.joinToString("") { "%02x".format(it) }
    }

    fun verifySecret(raw: String, expectedHash: String): Boolean {
        if (expectedHash.isBlank()) return false
        return hashSecret(raw).equals(expectedHash, ignoreCase = true)
    }

    fun formatDpadReadable(sequence: String): String {
        return sequence.split(",")
            .filter { it.isNotBlank() }
            .joinToString(" ") {
                when (it.uppercase()) {
                    "U" -> "↑"
                    "D" -> "↓"
                    "L" -> "←"
                    "R" -> "→"
                    else -> it
                }
            }
    }

    fun normalizeDpad(input: String): String {
        return input.uppercase()
            .replace("↑", "U")
            .replace("↓", "D")
            .replace("←", "L")
            .replace("→", "R")
            .replace(" ", "")
            .split(",", "")
            .filter { it in setOf("U", "D", "L", "R") }
            .joinToString(",")
    }
}
