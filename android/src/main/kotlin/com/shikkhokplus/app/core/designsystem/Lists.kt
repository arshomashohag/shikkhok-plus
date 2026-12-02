package com.shikkhokplus.app.core.designsystem

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyListScope
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.shape.ZeroCornerSize
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.layout.Layout
import androidx.compose.ui.layout.Measurable
import androidx.compose.ui.layout.MeasureResult
import androidx.compose.ui.layout.MeasureScope
import androidx.compose.ui.unit.Constraints
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import com.shikkhokplus.app.core.format.Numerals
import android.icu.text.BreakIterator

/*
 * The list row and the section that holds rows: the two pieces most
 * screens are built from (declutter, step two).
 *
 * **What the row allows is the point.** A primary line, at most ONE meta
 * line, an optional exception line, and a trailing value. Rows across the
 * app had grown three and four facts joined by " · " under every name, and
 * a screen measured 30-40 separate pieces of text before scrolling. A row
 * that can only hold one meta line makes each screen choose which fact
 * matters there, and sends the rest to the detail screen a tap away.
 *
 * **Space groups, boxes do not.** A section is a heading and its rows on
 * one surface with inset dividers between them; no card border, no shadow.
 */

/** Test tag on a [ListRow]'s meta line. */
const val TAG_LIST_ROW_META: String = "list_row_meta"

/** Test tag on a [ListRow]'s exception line. */
const val TAG_LIST_ROW_FLAG: String = "list_row_flag"

/**
 * One row of a list.
 *
 * @param primary What the row is: a name, a batch, a class. Two lines at
 *   most, then an ellipsis, never a silent clip.
 * @param modifier The layout modifier
 * @param meta The one fact under it that matters on this screen, or
 *   null. One line; a longer one ends in an ellipsis.
 * @param flag An exception worth the reader's eye ("Never reminded",
 *   "Declined by this number"), in the error ink, or null. Only for what
 *   is unusual, never a second meta line.
 * @param leading An avatar ([RowAvatar]), a time or an icon, or null
 * @param trailing The value at the end: an amount over a short status,
 *   end-aligned, or null
 * @param onClick What a tap opens, or null for a row that opens nothing
 * @param onClickLabel What TalkBack says a tap does ("Open seat"), or
 *   null for the platform's default
 */
@Composable
fun ListRow(
    primary: String,
    modifier: Modifier = Modifier,
    meta: String? = null,
    flag: String? = null,
    leading: (@Composable () -> Unit)? = null,
    trailing: (@Composable ColumnScope.() -> Unit)? = null,
    onClick: (() -> Unit)? = null,
    onClickLabel: String? = null,
) {
    val clickable =
        if (onClick != null) {
            Modifier.clickable(role = Role.Button, onClickLabel = onClickLabel, onClick = onClick)
        } else {
            Modifier
        }
    Layout(
        modifier =
            modifier
                .fillMaxWidth()
                .then(clickable)
                .heightIn(min = LocalTouchScale.current.rowSingle)
                .padding(start = 16.dp, end = 12.dp, top = 10.dp, bottom = 10.dp),
        content = {
            Box { leading?.invoke() }
            Column {
                Text(
                    primary,
                    style = MaterialTheme.typography.titleMedium,
                    maxLines = 2,
                    overflow = TextOverflow.Ellipsis,
                )
                if (meta != null) {
                    Text(
                        meta,
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                        modifier = Modifier.testTag(TAG_LIST_ROW_META),
                    )
                }
                if (flag != null) {
                    Text(
                        flag,
                        style = MaterialTheme.typography.bodySmall.copy(fontWeight = FontWeight.SemiBold),
                        color = MaterialTheme.colorScheme.error,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                        modifier = Modifier.testTag(TAG_LIST_ROW_FLAG),
                    )
                }
            }
            Column(horizontalAlignment = Alignment.End) { trailing?.invoke(this) }
        },
    ) { measurables, constraints ->
        rowLayout(measurables, constraints, gap = 12.dp.roundToPx())
    }
}

/**
 * Lays out a [ListRow]: leading, then the text, then the trailing value.
 *
 * **The trailing value drops under the text when it would crowd it.**
 * A chip that never wraps ("শেষ তারিখ 15 ডিসেম্বর", "৳2,000 · 17 days")
 * beside a name at the largest text size left the name a few letters
 * wide and the meta line an ellipsis. The value stays beside the text
 * while the text either fits whole next to it or keeps at least
 * [MIN_TEXT_SHARE] of the width; past that, it sits on its own line under
 * the text, so the name keeps its width and the chip stays whole. At the
 * usual sizes nothing moves.
 */
private fun MeasureScope.rowLayout(measurables: List<Measurable>, constraints: Constraints, gap: Int): MeasureResult {
    val (leadingM, textM, trailingM) = measurables
    val loose = constraints.copy(minWidth = 0, minHeight = 0)
    val leading = leadingM.measure(loose)
    val leadingSpace = if (leading.width > 0) leading.width + gap else 0
    val available = (constraints.maxWidth - leadingSpace).coerceAtLeast(0)
    val trailingWidth = trailingM.maxIntrinsicWidth(constraints.maxHeight)
    val room = available - trailingWidth - gap
    val textNeeds = minOf(textM.maxIntrinsicWidth(constraints.maxHeight), (available * MIN_TEXT_SHARE).toInt())
    val inline = trailingWidth == 0 || room >= textNeeds
    val textWidth = if (inline && trailingWidth > 0) available - trailingWidth - gap else available
    val text = textM.measure(loose.copy(maxWidth = textWidth.coerceAtLeast(0)))
    val trailing = trailingM.measure(loose.copy(maxWidth = available))
    val stackGap = if (trailing.height > 0) gap / 2 else 0
    val contentHeight =
        if (inline) maxOf(leading.height, text.height, trailing.height) else text.height + stackGap + trailing.height
    val height = maxOf(contentHeight, leading.height, constraints.minHeight)
    return layout(constraints.maxWidth, height) {
        leading.placeRelative(0, (height - leading.height) / 2)
        if (inline) {
            text.placeRelative(leadingSpace, (height - text.height) / 2)
            trailing.placeRelative(constraints.maxWidth - trailing.width, (height - trailing.height) / 2)
        } else {
            val top = (height - contentHeight) / 2
            text.placeRelative(leadingSpace, top)
            trailing.placeRelative(leadingSpace, top + text.height + stackGap)
        }
    }
}

/** The least of the row's width the text keeps beside a trailing value. */
private const val MIN_TEXT_SHARE = 0.55f

/**
 * A round avatar holding a name's first letter: the first grapheme, so a
 * Bangla name shows a whole letter with its vowel sign, not half of one.
 *
 * Decorative: the name it stands for is the row's primary line.
 *
 * @param name The name
 */
@Composable
fun RowAvatar(name: String) {
    Box(
        Modifier.size(40.dp).background(MaterialTheme.colorScheme.surfaceContainerHigh, CircleShape),
        contentAlignment = Alignment.Center,
    ) {
        Text(firstLetter(name), style = MaterialTheme.typography.titleMedium)
    }
}

/**
 * The first user-perceived letter of [name], or "?" for a blank one.
 *
 * ICU's iterator, not `java.text`'s: before JDK 20 the latter splits a
 * Bangla consonant from its vowel sign, so "তা" would come out as "ত" in
 * a JVM test while passing on a phone.
 *
 * @param name The name
 * @return One grapheme
 */
fun firstLetter(name: String): String {
    val trimmed = name.trim()
    if (trimmed.isEmpty()) return "?"
    val letters = BreakIterator.getCharacterInstance().apply { setText(trimmed) }
    return trimmed.substring(0, letters.next())
}

/**
 * The action at a section heading's end, such as "Review all".
 *
 * @property label What it says
 * @property onClick What it opens
 * @property tag A test tag for it, or null
 */
data class SectionAction(val label: String, val onClick: () -> Unit, val tag: String? = null)

/**
 * A section's heading: the title at the section step, a count beside it,
 * and an action at the end.
 *
 * The count sits in a pill rather than in the title ("To verify · 8"), so
 * the heading reads as a heading and the number reads as a number.
 *
 * @param title What the section holds
 * @param modifier The layout modifier
 * @param count How many there are, or null to show none
 * @param action An action at the end, or null
 * @param aside A figure at the end instead of an action, such as a
 *   group's total, or null
 */
@Composable
fun SectionHeading(
    title: String,
    modifier: Modifier = Modifier,
    count: Int? = null,
    action: SectionAction? = null,
    aside: String? = null,
) {
    Row(
        modifier.fillMaxWidth().heightIn(min = 40.dp),
        horizontalArrangement = Arrangement.spacedBy(8.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Row(
            // The title and its count are one heading to TalkBack.
            Modifier.weight(1f).semantics(mergeDescendants = true) {}.asHeading(),
            horizontalArrangement = Arrangement.spacedBy(8.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Text(title, style = MaterialTheme.typography.titleLarge, modifier = Modifier.weight(1f, fill = false))
            if (count != null) CountPill(count)
        }
        if (aside != null) {
            Text(
                aside,
                style = MaterialTheme.typography.titleMedium,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
        }
        if (action != null) {
            TextButton(onClick = action.onClick, modifier = action.tag?.let { Modifier.testTag(it) } ?: Modifier) {
                Text(action.label, style = MaterialTheme.typography.labelLarge)
            }
        }
    }
}

@Composable
private fun CountPill(count: Int) {
    Box(
        Modifier
            .heightIn(min = 24.dp)
            .background(MaterialTheme.colorScheme.surfaceContainerHigh, CircleShape)
            .padding(horizontal = 8.dp),
        contentAlignment = Alignment.Center,
    ) {
        Text(
            Numerals.count(count),
            style = MaterialTheme.typography.labelMedium,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
        )
    }
}

/**
 * A section of rows: [SectionHeading], then [items] on one surface with
 * inset dividers between them, or [empty] when there are none.
 *
 * @param T What one row shows
 * @param title What the section holds
 * @param items The rows' data, in order
 * @param modifier The layout modifier
 * @param count The heading's count, or null to show none
 * @param action An action at the heading's end, or null
 * @param empty What to say when [items] is empty, or null to say nothing
 * @param row Draws one item, usually as a [ListRow]
 */
@Composable
fun <T> ListSection(
    title: String,
    items: List<T>,
    modifier: Modifier = Modifier,
    count: Int? = null,
    action: SectionAction? = null,
    empty: String? = null,
    row: @Composable (T) -> Unit,
) {
    Column(modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(8.dp)) {
        SectionHeading(title, count = count, action = action)
        if (items.isEmpty()) {
            if (empty != null) {
                Text(
                    empty,
                    style = MaterialTheme.typography.bodyMedium,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
            }
        } else {
            ListSurface {
                items.forEachIndexed { index, item ->
                    if (index > 0) RowDivider()
                    row(item)
                }
            }
        }
    }
}

/**
 * Rows on one surface: the page's white, rounded, with no border and no
 * shadow. For a list a screen builds itself; [ListSection] uses it.
 *
 * @param content The rows, separated by [RowDivider]
 */
@Composable
fun ListSurface(content: @Composable ColumnScope.() -> Unit) {
    Column(
        Modifier.fillMaxWidth().background(MaterialTheme.colorScheme.surface, MaterialTheme.shapes.medium),
        content = content,
    )
}

/** The divider between rows, inset from the start as the boards draw it. */
@Composable
fun RowDivider() {
    HorizontalDivider(Modifier.padding(start = 16.dp), color = MaterialTheme.colorScheme.surfaceContainerHigh)
}

/**
 * A [ListSection] for a lazy list: the heading as one item, then one item
 * per row, each drawing its own slice of the shared surface (rounded at
 * the top for the first row, at the bottom for the last) with the inset
 * divider above it.
 *
 * **One lazy item per row, keyed**, so a section of two hundred students
 * composes the dozen on screen rather than all of them, and a row keeps
 * its place when the list reloads. Use [ListSection] for short lists
 * inside a scrolling column.
 *
 * @param T What one row shows
 * @param key A key for the section, unique in the list
 * @param items The rows' data, in order
 * @param itemKey A stable key for one row, unique in the section
 * @param heading The section's heading, usually a [SectionHeading]
 * @param row Draws one item, usually as a [ListRow]
 */
fun <T> LazyListScope.listSection(
    key: String,
    items: List<T>,
    itemKey: (T) -> Any,
    heading: @Composable () -> Unit,
    row: @Composable (T) -> Unit,
) {
    item(key = "$key-heading") { Box(Modifier.padding(top = 14.dp, bottom = 8.dp)) { heading() } }
    itemsIndexed(items, key = { _, item -> "$key-${itemKey(item)}" }) { index, item ->
        val card = MaterialTheme.shapes.medium
        val shape =
            card.copy(
                topStart = if (index == 0) card.topStart else ZeroCornerSize,
                topEnd = if (index == 0) card.topEnd else ZeroCornerSize,
                bottomStart = if (index == items.lastIndex) card.bottomStart else ZeroCornerSize,
                bottomEnd = if (index == items.lastIndex) card.bottomEnd else ZeroCornerSize,
            )
        Column(Modifier.fillMaxWidth().background(MaterialTheme.colorScheme.surface, shape)) {
            if (index > 0) RowDivider()
            row(item)
        }
    }
}
