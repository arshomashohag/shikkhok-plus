package com.shikkhokplus.app.core.designsystem

import kotlin.test.Test
import kotlin.test.assertEquals

/**
 * What the code field keeps of what arrives: typed, pasted or autofilled.
 *
 * An autofilled value can be a whole SMS body, and a Bangla keyboard
 * types Bengali digits; both must become six ASCII digits.
 */
class OtpDigitsTest {

    @Test
    fun `Bengali digits become ASCII digits`() {
        // The earlier filter kept a Bengali digit unconverted, because
        // Char.isDigit is true for it before the conversion arm ran.
        assertEquals("482913", otpDigits("৪৮২৯১৩"))
    }

    @Test
    fun `an autofilled message keeps only its first six digits`() {
        assertEquals("482913", otpDigits("Your ShikkhokPlus code is 482913. It expires in 10 minutes"))
    }

    @Test
    fun `fewer than six digits are kept as typed`() {
        assertEquals("48", otpDigits("4 8"))
        assertEquals("", otpDigits("abc"))
    }
}
