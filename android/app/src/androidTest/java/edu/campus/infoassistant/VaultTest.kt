package edu.campus.infoassistant

import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import org.junit.Assert.*
import org.junit.Test
import org.junit.runner.RunWith

@RunWith(AndroidJUnit4::class)
class VaultTest {
    @Test fun testCredentialEncryptionReplacementAndDeletion() {
        val context = InstrumentationRegistry.getInstrumentation().targetContext
        val vault = Vault(context,"vault-test")
        try {
            vault.put("test-provider","fictional-value-one")
            val prefs=context.getSharedPreferences("vault-test",0)
            assertFalse(prefs.all.values.any { it.toString().contains("fictional") })
            assertEquals("fictional-value-one",Vault(context,"vault-test").get("test-provider"))
            vault.put("test-provider","fictional-value-two")
            assertEquals("fictional-value-two",vault.get("test-provider"))
            vault.remove("test-provider")
            assertNull(vault.get("test-provider"))
        } finally { vault.clear() }
    }
}
