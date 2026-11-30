package com.shikkhokplus.app.feature.auth

import com.shikkhokplus.app.core.model.PostalAddress
import com.shikkhokplus.app.core.network.ErrorBody
import com.shikkhokplus.app.core.network.ErrorEnvelope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.test.StandardTestDispatcher
import kotlinx.coroutines.test.advanceUntilIdle
import kotlinx.coroutines.test.resetMain
import kotlinx.coroutines.test.runTest
import kotlinx.coroutines.test.setMain
import kotlin.test.AfterTest
import kotlin.test.BeforeTest
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertTrue

/** Sign-up step 5: the optional address, skipped or saved, never queued. */
@OptIn(ExperimentalCoroutinesApi::class)
class SignupAddressViewModelTest {
    private val dispatcher = StandardTestDispatcher()

    @BeforeTest
    fun setUp() = Dispatchers.setMain(dispatcher)

    @AfterTest
    fun tearDown() = Dispatchers.resetMain()

    @Test
    fun `skip and an empty finish send nothing`() = runTest(dispatcher) {
        val saved = mutableListOf<PostalAddress>()
        val skipping = SignupAddressViewModel { saved += it; AuthResult.Ok(Unit) }
        skipping.skip()
        assertTrue(skipping.state.value.done)

        val finishing = SignupAddressViewModel { saved += it; AuthResult.Ok(Unit) }
        finishing.finish()
        advanceUntilIdle()
        assertTrue(finishing.state.value.done)
        assertTrue(saved.isEmpty())
    }

    @Test
    fun `a typed postcode must be four digits, and the parts given are saved`() = runTest(dispatcher) {
        val saved = mutableListOf<PostalAddress>()
        val model = SignupAddressViewModel { saved += it; AuthResult.Ok(Unit) }

        model.edit(PostalAddress(city = "Dhaka", postcode = "12"))
        model.finish()
        assertTrue(model.state.value.postcodeInvalid)
        assertTrue(saved.isEmpty())

        model.edit(PostalAddress(city = "Dhaka"))
        model.finish()
        advanceUntilIdle()
        assertEquals(listOf(PostalAddress(city = "Dhaka")), saved)
        assertTrue(model.state.value.done)
    }

    @Test
    fun `a failed save keeps the input and can be retried`() = runTest(dispatcher) {
        var answer: AuthResult<Unit> = AuthResult.TransportFailure
        val model = SignupAddressViewModel { answer }
        model.edit(PostalAddress(city = "Dhaka"))

        model.finish()
        advanceUntilIdle()
        assertEquals("error.network.unreachable", model.state.value.failedKey)
        assertEquals("Dhaka", model.state.value.address.city)

        answer = AuthResult.Refused(ErrorEnvelope(ErrorBody("INVALID", false, "profile.address.invalid")))
        model.finish()
        advanceUntilIdle()
        assertEquals("profile.address.invalid", model.state.value.failedKey)

        answer = AuthResult.Ok(Unit)
        model.finish()
        advanceUntilIdle()
        assertTrue(model.state.value.done)
    }
}
