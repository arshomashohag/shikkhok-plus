package com.shikkhokplus.app.feature.pay

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.shikkhokplus.app.core.format.dhakaTodayIso
import com.shikkhokplus.app.core.network.ExtraFeeRefDto
import com.shikkhokplus.app.core.network.FamilyPaymentMethodsDto
import com.shikkhokplus.app.core.network.OwedTogetherDto
import com.shikkhokplus.app.core.network.PaymentSubmitDto
import com.shikkhokplus.app.core.network.PaymentSubmittedDto
import com.shikkhokplus.app.core.network.StudentBatchDto
import com.shikkhokplus.app.feature.auth.AuthResult
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import java.util.UUID

/** What sending money needs from the network. */
interface PayRepository {
    /**
     * Read the accepted seats the payer may pay for.
     *
     * @return One row per accepted seat
     */
    suspend fun seats(): AuthResult<List<StudentBatchDto>>

    /**
     * Read the methods the seat's teacher accepts.
     *
     * @param enrollmentId Any seat in the batch
     * @return The methods and suggestions
     */
    suspend fun methods(enrollmentId: String): AuthResult<FamilyPaymentMethodsDto>

    /**
     * Read what the chosen children owe together.
     *
     * @param enrollmentIds The chosen seats
     * @param extraFeeId The exam or other fee the payment is for, or null
     *   for the monthly fee
     * @return The server's owed figures
     */
    suspend fun owed(enrollmentIds: List<String>, extraFeeId: String? = null): AuthResult<OwedTogetherDto>

    /**
     * Record a payment for the teacher to check.
     *
     * @param payment What was paid
     * @return The recorded payment
     */
    suspend fun submit(payment: PaymentSubmitDto): AuthResult<PaymentSubmittedDto>
}

/**
 * Holds the "Send money" flow: choose how, fill in, send, sent.
 *
 * **Never queued.** A payment write needs a connection [TC-8, D-9]; a
 * failed send keeps what was typed and asks the payer to send again.
 * Money figures are the server's: the owed line and the suggested
 * amount are read, never summed here [TC-9].
 *
 * @property repository The network
 * @property today Bangladesh's current date, `yyyy-MM-dd`
 * @property newMutationId Generates a payment's replay key; injectable
 *   so a test can assert which key a send carried
 */
class PayViewModel(
    private val repository: PayRepository,
    private val today: () -> String = ::dhakaTodayIso,
    private val newMutationId: () -> String = { UUID.randomUUID().toString() },
) : ViewModel() {

    private val _state = MutableStateFlow<PayUiState>(PayUiState.Loading)

    /** What the screen renders. */
    val state: StateFlow<PayUiState> = _state.asStateFlow()

    private var batches: List<PayBatch> = emptyList()

    /**
     * What was typed, kept while the payer steps back to choose another
     * way of paying, so moving between steps never loses it.
     */
    private var draft: Draft? = null

    /**
     * Read the seats and open on the batch holding [preselect].
     *
     * @param preselect A seat to start on, or null
     */
    fun load(preselect: String? = null) {
        _state.value = PayUiState.Loading
        draft = null
        viewModelScope.launch {
            when (val result = repository.seats()) {
                is AuthResult.Ok -> {
                    batches = PayMapper.batches(result.value)
                    val first =
                        batches.firstOrNull { batch -> batch.seats.any { it.enrollmentId == preselect } }
                            ?: batches.firstOrNull()
                    if (first == null) {
                        _state.value = PayUiState.NoSeats
                    } else {
                        openMethods(first, PayMapper.initialSelection(first, preselect))
                    }
                }
                is AuthResult.Refused -> _state.value = failed(result)
                AuthResult.TransportFailure -> _state.value = PayUiState.Failed(PayMapper.OFFLINE_KEY, true)
            }
        }
    }

    /**
     * Pick another batch. Keeps the way of paying when the new batch's
     * teacher offers the same method; otherwise asks again.
     *
     * @param key The batch
     */
    fun chooseBatch(key: String) {
        val batch = batches.firstOrNull { it.key == key } ?: return
        val current = _state.value
        val previous = (current as? PayUiState.Filling)
        if (current is PayUiState.Methods && current.scope.batch.key == key) return
        if (previous != null && previous.scope.batch.key == key) return
        viewModelScope.launch {
            val selected = PayMapper.initialSelection(batch, null)
            val scope = scopeFor(batch, selected) ?: return@launch
            val choice = (previous?.choice as? PayChoice.Method)?.method
            val same = scope.methods.firstOrNull { it.methodId == choice?.methodId }
            when {
                previous != null && same != null ->
                    _state.value = previous.copy(scope = scope, choice = PayChoice.Method(same), owed = null)
                previous != null && previous.choice is PayChoice.Cash ->
                    _state.value = previous.copy(scope = scope, owed = null)
                else -> {
                    // Another teacher: what was typed was for the last one.
                    draft = null
                    _state.value = PayUiState.Methods(scope, owedLoading = true)
                }
            }
            refreshOwed()
        }
    }

    /**
     * Mark a way of paying as chosen on step 1. Continue opens it.
     *
     * @param choice A listed method, or cash
     */
    fun pick(choice: PayChoice) {
        _state.update { current -> (current as? PayUiState.Methods)?.copy(picked = choice) ?: current }
    }

    /** Step 1's Continue: open the way of paying picked. */
    fun proceed() {
        val methods = _state.value as? PayUiState.Methods ?: return
        if (methods.owedLoading) return
        methods.picked?.let(::choose)
    }

    /**
     * Choose where the money went and open its first step.
     *
     * @param choice A listed method, or cash
     */
    fun choose(choice: PayChoice) {
        val methods = _state.value as? PayUiState.Methods ?: return
        val kept = draft
        val opened =
            PayUiState.Filling(
                scope = methods.scope,
                choice = choice,
                owed = null,
                form = kept?.form ?: PayForm(paidOn = today()),
                attempt = kept?.attempt,
                forFee = methods.forFee,
                feeOptions = methods.feeOptions,
                suggestedAmount = kept?.suggested,
                step = PayMapper.firstStep(choice),
            )
        val owed = methods.owed
        _state.value = if (owed != null) withOwed(opened, owed) else opened
        if (owed == null && !methods.owedLoading) viewModelScope.launch { refreshOwed() }
    }

    /** Step 2's "I've sent ৳X": on to telling the teacher. */
    fun sentMoney() {
        _state.update { current ->
            if (current is PayUiState.Filling && current.step == PayStep.SEND) {
                current.copy(step = PayStep.TELL)
            } else {
                current
            }
        }
    }

    /** Cash's "Already handed it over? Tell your teacher": the cash form. */
    fun tellCash() {
        _state.update { current ->
            if (current is PayUiState.Filling && current.step == PayStep.CASH) {
                current.copy(step = PayStep.TELL)
            } else {
                current
            }
        }
    }

    /**
     * Say what the payment is for: the monthly fee, or one exam or other
     * fee the server offered. The owed line is read again for it.
     *
     * @param extraFeeId The fee, or null for the monthly fee
     */
    fun chooseFee(extraFeeId: String?) {
        val next =
            when (val current = _state.value) {
                is PayUiState.Methods ->
                    current
                        .takeIf { feeChoosable(it.forFee, it.feeOptions, extraFeeId) }
                        ?.copy(forFee = extraFeeId, owed = null, owedLoading = true, owedFailed = false)
                is PayUiState.Filling ->
                    current
                        .takeIf { feeChoosable(it.forFee, it.feeOptions, extraFeeId) }
                        ?.copy(forFee = extraFeeId, owed = null)
                        ?.let { it.copy(problem = PayMapper.requestOf(it).second) }
                else -> null
            } ?: return
        _state.value = next
        viewModelScope.launch { refreshOwed() }
    }

    /**
     * Whether a fee can be chosen: a different one, and either the
     * monthly fee or one the server offered.
     */
    private fun feeChoosable(current: String?, options: List<ExtraFeeRefDto>, wanted: String?): Boolean =
        current != wanted && (wanted == null || options.any { it.extraFeeId == wanted })

    /**
     * Back one step: from telling the teacher to sending the money (mobile)
     * or to the cash steps; otherwise to step 1, keeping what was typed
     * and the way of paying picked.
     */
    fun back() {
        val filling = _state.value as? PayUiState.Filling ?: return
        if (filling.sending) return
        val next =
            when {
                filling.step == PayStep.TELL && filling.choice is PayChoice.Cash -> filling.copy(step = PayStep.CASH)
                filling.step == PayStep.TELL && PayMapper.firstStep(filling.choice) == PayStep.SEND ->
                    filling.copy(step = PayStep.SEND)
                else -> {
                    draft = Draft(filling.form, filling.suggestedAmount, filling.attempt)
                    PayUiState.Methods(
                        scope = filling.scope,
                        picked = filling.choice,
                        owed = filling.owed,
                        owedLoading = filling.owed == null,
                        forFee = filling.forFee,
                        feeOptions = filling.feeOptions,
                    )
                }
            }
        _state.value = next
        if (next is PayUiState.Methods && next.owedLoading) viewModelScope.launch { refreshOwed() }
    }

    /**
     * Whether leaving the flow now would lose what the payer typed; the
     * screen asks "Discard what you typed?" first when it would.
     *
     * @return Whether there is typed input
     */
    fun hasTyped(): Boolean =
        when (val current = _state.value) {
            is PayUiState.Filling -> PayMapper.hasTyped(current.form, current.suggestedAmount)
            is PayUiState.Methods -> draft?.let { PayMapper.hasTyped(it.form, it.suggested) } == true
            else -> false
        }

    /**
     * Add or drop a child from the payment. At least one child stays.
     *
     * @param enrollmentId The child's seat
     */
    fun toggleChild(enrollmentId: String) {
        val scope =
            when (val current = _state.value) {
                is PayUiState.Methods -> current.scope
                is PayUiState.Filling -> current.scope
                else -> return
            }
        val selected = scope.selected
        val inBatch = scope.batch.seats.map { it.enrollmentId }
        val next =
            if (enrollmentId in selected) {
                selected - enrollmentId
            } else {
                inBatch.filter { it in selected || it == enrollmentId }
            }
        if (next.isEmpty() || next == selected) return
        _state.update { current ->
            when (current) {
                is PayUiState.Methods ->
                    current.copy(scope = current.scope.copy(selected = next), owed = null, owedLoading = true)
                is PayUiState.Filling -> current.copy(scope = current.scope.copy(selected = next), owed = null)
                else -> current
            }
        }
        viewModelScope.launch { refreshOwed() }
    }

    /**
     * Change what has been typed.
     *
     * @param form The form as it now reads
     */
    fun type(form: PayForm) {
        _state.update { current ->
            if (current !is PayUiState.Filling) return@update current
            val next = current.copy(form = form)
            next.copy(problem = PayMapper.requestOf(next).second)
        }
    }

    /**
     * Send the payment for checking, if the form has the shape of one.
     *
     * The payment carries its attempt's replay key, and the attempt is
     * kept in the state through a failure: tapping Send again on the
     * same payment re-sends the same key, which is what lets the server
     * recognise a send that timed out after it was recorded. A replayed
     * send is answered with the original submission, as a success --
     * carrying its stored status, which may already be decided.
     */
    fun send() {
        val filling = _state.value as? PayUiState.Filling ?: return
        if (filling.sending) return
        val payment = PayMapper.requestOf(filling).first ?: return
        val attempt = PayMapper.attemptFor(filling.attempt, payment, newMutationId)
        val sending = filling.copy(sending = true, failedKey = null, attempt = attempt)
        _state.value = sending
        viewModelScope.launch {
            _state.value =
                when (val result = repository.submit(attempt.request)) {
                    is AuthResult.Ok -> {
                        draft = null
                        PayUiState.Sent(
                            filling.scope.batch.name,
                            filling.scope.teacherName,
                            filling.choice,
                            result.value,
                            payment.transactionId ?: payment.fromAccount,
                            PayMapper.outcomeOf(result.value.status),
                        )
                    }
                    is AuthResult.Refused ->
                        sending.copy(sending = false, failedKey = result.envelope.error.messageKey)
                    AuthResult.TransportFailure -> sending.copy(sending = false, failedKey = PayMapper.OFFLINE_KEY)
                }
        }
    }

    private suspend fun openMethods(batch: PayBatch, selected: List<String>) {
        val scope = scopeFor(batch, selected) ?: return
        _state.value = PayUiState.Methods(scope, owedLoading = true)
        refreshOwed()
    }

    private suspend fun scopeFor(batch: PayBatch, selected: List<String>): PayScope? =
        when (val result = repository.methods(batch.seats.first().enrollmentId)) {
            is AuthResult.Ok ->
                PayScope(batches, batch, selected, result.value.methods, result.value.teacherDisplayName)
            is AuthResult.Refused -> {
                _state.value = failed(result)
                null
            }
            AuthResult.TransportFailure -> {
                _state.value = PayUiState.Failed(PayMapper.OFFLINE_KEY, true)
                null
            }
        }

    /**
     * Read what the chosen seats owe and give it to whichever step is
     * showing, unless the seats or the fee changed while it was read.
     */
    private suspend fun refreshOwed() {
        val (asked, fee) =
            when (val current = _state.value) {
                is PayUiState.Methods -> current.scope.selected to current.forFee
                is PayUiState.Filling -> current.scope.selected to current.forFee
                else -> return
            }
        val owed = (repository.owed(asked, fee) as? AuthResult.Ok)?.value
        _state.update { current -> givenOwed(current, asked, fee, owed) }
    }

    private fun givenOwed(
        current: PayUiState,
        asked: List<String>,
        fee: String?,
        owed: OwedTogetherDto?,
    ): PayUiState =
        when {
            current is PayUiState.Methods && current.scope.selected == asked && current.forFee == fee ->
                if (owed == null) {
                    current.copy(owedLoading = false, owedFailed = true)
                } else {
                    current.copy(
                        owed = owed,
                        owedLoading = false,
                        owedFailed = false,
                        // The options are the monthly read's: asked for one
                        // fee, the server answers for that fee alone.
                        feeOptions = if (fee == null) owed.extraFeeOptions else current.feeOptions,
                    )
                }
            current is PayUiState.Filling && current.scope.selected == asked && current.forFee == fee &&
                owed != null -> withOwed(current, owed)
            else -> current
        }

    /**
     * A form given the server's owed figure: the amount is filled in from
     * it while the field is empty or still shows the last figure the form
     * filled in; anything the payer typed is kept.
     */
    private fun withOwed(current: PayUiState.Filling, owed: OwedTogetherDto): PayUiState.Filling {
        val replace = current.form.amount.isBlank() || current.form.amount == current.suggestedAmount
        val suggested = owed.owedTogether.takeIf { it.amount.signum() > 0 }?.toString().orEmpty()
        return current.copy(
            owed = owed,
            form = if (replace) current.form.copy(amount = suggested) else current.form,
            suggestedAmount = if (replace) suggested else current.suggestedAmount,
            // The options are the monthly read's: asked for one fee, the
            // server answers for that fee alone.
            feeOptions = if (current.forFee == null) owed.extraFeeOptions else current.feeOptions,
        )
    }

    private fun failed(refused: AuthResult.Refused): PayUiState.Failed =
        PayUiState.Failed(refused.envelope.error.messageKey, refused.envelope.error.retryable)

    /**
     * What was typed, set aside while the payer is back on step 1.
     *
     * @property form The form
     * @property suggested The amount the form last filled in, or null
     * @property attempt The last attempt sent, or null
     */
    private data class Draft(val form: PayForm, val suggested: String?, val attempt: PaymentAttempt?)
}
