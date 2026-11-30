package com.shikkhokplus.app.feature.pay

import com.shikkhokplus.app.core.model.Money
import com.shikkhokplus.app.core.network.PaymentSubmitDto
import com.shikkhokplus.app.core.network.StudentBatchDto

/**
 * The decisions that are the phone's to make: how seats group into
 * batches, and whether what was typed has the shape of a payment. Every
 * amount and every owed figure is the server's.
 */
object PayMapper {
    /** The key shown when the device cannot reach the server at all. */
    const val OFFLINE_KEY: String = "error.network.unreachable"

    /** The shortest transaction ID any of the services issues. */
    private const val MIN_TRANSACTION_ID = 6

    /** The purpose a payment for one exam or other fee carries. */
    private const val PURPOSE_EXTRA = "extra"

    /**
     * Group the payer's accepted seats by batch, keeping the server's order.
     *
     * Keys on batch name plus teacher because family responses carry no
     * batch id; the server should add one, and two same-named batches by
     * one teacher would merge until it does.
     *
     * @param seats The seats the server listed
     * @return One entry per batch
     */
    fun batches(seats: List<StudentBatchDto>): List<PayBatch> =
        seats
            .groupBy { "${it.batchName}|${it.teacherDisplayName.orEmpty()}" }
            .map { (key, group) ->
                PayBatch(key, group.first().batchName, group.map { PaySeat(it.enrollmentId, it.childName) })
            }

    /**
     * The seats a payment starts out covering.
     *
     * @param batch The chosen batch
     * @param preselect A seat to start on, or null
     * @return That seat when it is in the batch, otherwise every seat
     */
    fun initialSelection(batch: PayBatch, preselect: String?): List<String> =
        batch.seats.map { it.enrollmentId }.let { all ->
            if (preselect != null && preselect in all) listOf(preselect) else all
        }

    /**
     * What to send, or the format problem stopping it. Null for both
     * when a field is simply not filled yet.
     *
     * @param filling The form as it stands
     * @return The payment to send, or the problem, or neither
     */
    fun requestOf(filling: PayUiState.Filling): Pair<PaymentSubmitDto?, FormProblem?> {
        val form = filling.form
        val amount = Money.fromTyped(form.amount)
        val reference = form.transactionId.trim()
        val account = form.fromAccount.trim()
        val choice = filling.choice
        val kind = (choice as? PayChoice.Method)?.method?.kind
        val missing =
            amount == null || form.paidOn.isBlank() || filling.scope.selected.isEmpty() ||
                (kind == "mobile" && reference.isEmpty()) || (kind == "bank" && account.isEmpty())
        return when {
            kind == "mobile" && reference.isNotEmpty() && reference.length < MIN_TRANSACTION_ID ->
                null to FormProblem.TRANSACTION_ID_SHORT
            missing || amount == null -> null to null
            else ->
                PaymentSubmitDto(
                    enrollmentIds = filling.scope.selected,
                    paymentMethodId = (choice as? PayChoice.Method)?.method?.methodId,
                    cash = choice is PayChoice.Cash,
                    amount = amount,
                    paidOn = form.paidOn,
                    transactionId = reference.takeIf { kind == "mobile" },
                    fromAccount = account.takeIf { kind == "bank" },
                    note = form.note.trim().ifEmpty { null },
                    purpose = filling.forFee?.let { PURPOSE_EXTRA },
                    extraFeeId = filling.forFee,
                ) to null
        }
    }

    /**
     * What still stops "Send for checking", in the form's order, so the
     * button never sits disabled without saying why [v2].
     *
     * @param filling The form as it stands
     * @return Each missing piece; empty when nothing is missing
     */
    fun missing(filling: PayUiState.Filling): List<Missing> {
        val form = filling.form
        val kind = (filling.choice as? PayChoice.Method)?.method?.kind
        return buildList {
            if (filling.scope.selected.isEmpty()) add(Missing.SEATS)
            if (kind == "mobile" && form.transactionId.isBlank()) add(Missing.TRANSACTION_ID)
            if (kind == "bank" && form.fromAccount.isBlank()) add(Missing.FROM_ACCOUNT)
            if (Money.fromTyped(form.amount) == null) add(Missing.AMOUNT)
            if (form.paidOn.isBlank()) add(Missing.PAID_ON)
        }
    }

    /**
     * The step a way of paying opens on: mobile money on "send the money",
     * a bank on its details and form together, cash on "hand it over".
     *
     * @param choice The way of paying
     * @return The first step after choosing
     */
    fun firstStep(choice: PayChoice): PayStep =
        when {
            choice is PayChoice.Cash -> PayStep.CASH
            (choice as PayChoice.Method).method.kind == "mobile" -> PayStep.SEND
            else -> PayStep.TELL
        }

    /**
     * Whether leaving now would lose something the payer typed, which
     * asks "Discard what you typed?" first. An amount the form filled in
     * from the server's figure is the form's, not the payer's.
     *
     * @param form What has been typed
     * @param suggested The amount the form last filled in, or null
     * @return Whether there is typed input to lose
     */
    fun hasTyped(form: PayForm, suggested: String?): Boolean =
        form.transactionId.isNotBlank() || form.fromAccount.isNotBlank() || form.note.isNotBlank() ||
            (form.amount.isNotBlank() && form.amount != suggested.orEmpty())

    /**
     * The figure a step names ("Pay ৳3,000 by bKash"): what was typed
     * when it reads as an amount above zero, else the server's owed
     * figure when above zero, else none. A choice between two figures,
     * never a sum.
     *
     * @param typed The amount as typed
     * @param owed The server's owed figure, or null
     * @return The figure to show, or null
     */
    fun shownAmount(typed: String, owed: Money?): Money? =
        Money.fromTyped(typed)?.takeIf { it.amount.signum() > 0 } ?: owed?.takeIf { it.amount.signum() > 0 }

    /**
     * The amount as a payer pastes it into a mobile-money app: the digits
     * and point with no symbol, and no ".00" for a whole figure.
     *
     * @param amount The amount
     * @return The text to copy
     */
    fun copyText(amount: Money): String = amount.toString().removeSuffix(".00")

    /**
     * Read the server's status for a sent payment.
     *
     * **Not always `pending`.** A resend carrying a replay key the server
     * already holds is answered with the original submission and its
     * stored status, so a resend after the teacher decided comes back
     * `approved` or `rejected` -- and telling the payer the teacher "will
     * check" a payment they already approved would be false.
     *
     * A status this build does not know reads as pending: the server
     * adds values additively [D-26], and pending is the reading that
     * claims nothing beyond "recorded".
     *
     * @param status The response's `status`
     * @return What the sent page shows
     */
    fun outcomeOf(status: String): SentOutcome =
        when (status) {
            "approved" -> SentOutcome.APPROVED
            "rejected" -> SentOutcome.REJECTED
            else -> SentOutcome.PENDING
        }

    /**
     * The attempt a send belongs to: the last one when the payment is
     * unchanged, otherwise a new one with a fresh key.
     *
     * Compared on the whole payment rather than on a "dirty" flag, so an
     * edit made and then undone is still the same payment -- and if the
     * first send did reach the server, the retry is recognised as it.
     *
     * @param previous The attempt last sent from this form, or null
     * @param payment What the form would send now, without a key
     * @param freshKey Generates a new key
     * @return The attempt to send
     */
    fun attemptFor(
        previous: PaymentAttempt?,
        payment: PaymentSubmitDto,
        freshKey: () -> String,
    ): PaymentAttempt =
        if (previous != null && previous.payment == payment) {
            previous
        } else {
            PaymentAttempt(payment, freshKey())
        }
}
