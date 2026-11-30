package com.shikkhokplus.app.core.designsystem

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.NavigationDrawerItem
import androidx.compose.material3.NavigationDrawerItemDefaults
import androidx.compose.material3.NavigationRail
import androidx.compose.material3.NavigationRailItem
import androidx.compose.material3.NavigationRailItemDefaults
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.VerticalDivider
import androidx.compose.material3.windowsizeclass.ExperimentalMaterial3WindowSizeClassApi
import androidx.compose.material3.windowsizeclass.WindowSizeClass
import androidx.compose.material3.windowsizeclass.WindowWidthSizeClass
import androidx.compose.runtime.Composable
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.DpSize
import androidx.compose.ui.unit.dp
import com.shikkhokplus.app.R

/** The icon rail. Not user-visible text. */
const val TAG_NAV_RAIL: String = "nav_rail"

/** The labelled rail. Not user-visible text. */
const val TAG_NAV_RAIL_LABELLED: String = "nav_rail_labelled"

/**
 * How the app's top-level navigation is drawn at the current width
 * (DS-Foundations, "Responsive model").
 */
enum class NavLayout {
    /** Phone, under 600dp: the bottom bar. */
    BOTTOM_BAR,

    /** Tablet, 600–1199dp: an 88dp icon rail replaces the bottom bar. */
    RAIL,

    /** 1200dp and wider: a labelled rail. */
    LABELLED_RAIL,
}

/**
 * Which navigation the shell draws. [BottomNav] reads it and draws
 * nothing on a wide window, so a screen that passes the bar to its
 * scaffold can never show it beside the rail.
 */
val LocalNavLayout = staticCompositionLocalOf { NavLayout.BOTTOM_BAR }

/** Where the labelled rail takes over from the icon rail (the web's desktop). */
private val LabelledRailMinWidth: Dp = 1200.dp

/**
 * The navigation for a window of [size].
 *
 * **Material's window size classes decide phone against tablet**
 * (compact is under 600dp), the conventional Google breakpoint. The
 * design adds one more step at 1200dp, where the rail grows labels; the
 * size classes have no such step, so that one is the design's own.
 *
 * Pure, so the breakpoints are unit-tested.
 *
 * @param size The space the app has, in dp
 * @return The navigation to draw
 */
@OptIn(ExperimentalMaterial3WindowSizeClassApi::class)
fun navLayoutFor(size: DpSize): NavLayout {
    val widthClass = WindowSizeClass.calculateFromSize(size).widthSizeClass
    return when {
        widthClass == WindowWidthSizeClass.Compact -> NavLayout.BOTTOM_BAR
        size.width >= LabelledRailMinWidth -> NavLayout.LABELLED_RAIL
        else -> NavLayout.RAIL
    }
}

/**
 * The 88dp icon rail for a tablet (600–1199dp).
 *
 * M3's `NavigationRail`, the conventional component, widened to the
 * design's 88dp. Labels stay under the icons: the design calls them
 * optional, and a Bangla reader is better served by a word than by an
 * icon alone. Each item is a tab with its selection announced.
 *
 * @param destinations The lens's tabs, in order
 * @param selectedIndex Which tab is current, or -1
 * @param onSelect Called with the index the person chose
 * @param modifier The layout modifier
 */
@Composable
fun ShikkhokNavRail(
    destinations: List<NavDestination>,
    selectedIndex: Int,
    onSelect: (Int) -> Unit,
    modifier: Modifier = Modifier,
) {
    Row(modifier.fillMaxHeight()) {
        NavigationRail(
            modifier = Modifier.width(RailWidth).testTag(TAG_NAV_RAIL),
            containerColor = MaterialTheme.colorScheme.surface,
        ) {
            Column(
                Modifier.selectableGroup().padding(top = Spacing.tight),
                verticalArrangement = Arrangement.spacedBy(Spacing.iconLabel),
                horizontalAlignment = Alignment.CenterHorizontally,
            ) {
                destinations.forEachIndexed { index, destination ->
                    val selected = index == selectedIndex
                    NavigationRailItem(
                        selected = selected,
                        onClick = { onSelect(index) },
                        enabled = destination.enabled,
                        icon = {
                            Box {
                                NavIcon(destination, selected)
                                NavBadge(
                                    destination,
                                    Modifier.align(Alignment.TopEnd).padding(start = 12.dp),
                                )
                            }
                        },
                        label = {
                            Text(
                                destination.label,
                                style = MaterialTheme.typography.labelSmall,
                                fontWeight = if (selected) FontWeight.Bold else FontWeight.SemiBold,
                                color = navLabelColor(destination, selected),
                            )
                        },
                        alwaysShowLabel = true,
                        colors =
                            NavigationRailItemDefaults.colors(
                                indicatorColor = MaterialTheme.colorScheme.primaryContainer,
                            ),
                        modifier = Modifier.testTag(destination.tag),
                    )
                }
            }
        }
        VerticalDivider(color = MaterialTheme.statusColors.hairline)
    }
}

/**
 * The labelled rail for a wide window (1200dp and wider): the product
 * name, then one row per tab with its icon, label and count.
 *
 * M3's `NavigationDrawerItem`, the conventional component for a
 * permanent labelled list of destinations; each row is a tab with its
 * selection announced.
 *
 * @param destinations The lens's tabs, in order
 * @param selectedIndex Which tab is current, or -1
 * @param onSelect Called with the index the person chose
 * @param modifier The layout modifier
 */
@Composable
fun ShikkhokLabelledRail(
    destinations: List<NavDestination>,
    selectedIndex: Int,
    onSelect: (Int) -> Unit,
    modifier: Modifier = Modifier,
) {
    Row(modifier.fillMaxHeight()) {
        Surface(color = MaterialTheme.colorScheme.surface, modifier = Modifier.testTag(TAG_NAV_RAIL_LABELLED)) {
            Column(
                Modifier
                    .width(LabelledRailWidth)
                    .fillMaxHeight()
                    .verticalScroll(rememberScrollState())
                    .padding(horizontal = Spacing.listItem, vertical = Spacing.screen)
                    .selectableGroup(),
                verticalArrangement = Arrangement.spacedBy(Spacing.iconLabel),
            ) {
                Text(
                    stringResource(R.string.app_name),
                    style = MaterialTheme.typography.titleLarge,
                    color = MaterialTheme.colorScheme.primary,
                    modifier = Modifier.padding(horizontal = Spacing.listItem, vertical = Spacing.tight),
                )
                destinations.forEachIndexed { index, destination ->
                    val selected = index == selectedIndex
                    NavigationDrawerItem(
                        label = {
                            Text(
                                destination.label,
                                style = MaterialTheme.typography.titleSmall,
                                color = navLabelColor(destination, selected),
                            )
                        },
                        selected = selected,
                        onClick = { if (destination.enabled) onSelect(index) },
                        icon = { NavIcon(destination, selected) },
                        badge = { NavBadge(destination) },
                        shape = MaterialTheme.shapes.small,
                        colors =
                            NavigationDrawerItemDefaults.colors(
                                selectedContainerColor = MaterialTheme.colorScheme.primaryContainer,
                                unselectedContainerColor = MaterialTheme.colorScheme.surface,
                            ),
                        modifier = Modifier.testTag(destination.tag),
                    )
                }
            }
        }
        VerticalDivider(color = MaterialTheme.statusColors.hairline)
    }
}

/** The icon rail's width, as DS-Foundations draws the tablet. */
val RailWidth: Dp = 88.dp

/** The labelled rail's width, as the web's desktop rail (248px). */
val LabelledRailWidth: Dp = 248.dp
