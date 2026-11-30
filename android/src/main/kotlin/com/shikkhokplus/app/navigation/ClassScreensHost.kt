package com.shikkhokplus.app.navigation

import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import com.shikkhokplus.app.core.ui.CalendarClassUi
import com.shikkhokplus.app.feature.classcalendar.ClassCalendarViewModel
import com.shikkhokplus.app.feature.classcalendar.ClassTarget
import com.shikkhokplus.app.feature.classcalendar.ui.ClassPickList

/**
 * What a tapped calendar day opens.
 *
 * **The class screen is a destination, not an overlay** (audit P13):
 * a day with one class opens it through [onOpen], which navigates to
 * [Destination.BatchClass], so the class has a deep link, predictive
 * back and a restore after process death. A day with several classes
 * still asks which one first, in the calendar's own list.
 *
 * Which screen the class then shows is the server's `recordable` and
 * `plannable` flags, read again by the destination.
 *
 * @param calendar The calendar's view model
 * @param onOpen Opens one class
 */
@Composable
internal fun ClassScreensHost(calendar: ClassCalendarViewModel, onOpen: (CalendarClassUi) -> Unit) {
    val target by calendar.target.collectAsState()
    val single =
        when (val open = target) {
            is ClassTarget.Record -> open.clazz
            is ClassTarget.Plan -> open.clazz
            is ClassTarget.ReadOnly -> open.clazz
            else -> null
        }
    LaunchedEffect(single) {
        single?.let {
            calendar.closeTarget()
            onOpen(it)
        }
    }
    (target as? ClassTarget.Choose)?.let { open ->
        ClassPickList(open.classes, onPick = calendar::chooseClass, onDismiss = calendar::closeTarget)
    }
}
