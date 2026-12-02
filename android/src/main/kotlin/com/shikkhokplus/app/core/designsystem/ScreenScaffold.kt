package com.shikkhokplus.app.core.designsystem

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.RowScope
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Text
import androidx.compose.material3.TopAppBar
import androidx.compose.material3.SnackbarHostState
import androidx.compose.material3.TopAppBarDefaults
import androidx.compose.material3.pulltorefresh.PullToRefreshBox
import androidx.compose.runtime.Composable
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.graphics.vector.PathData
import androidx.compose.ui.graphics.vector.rememberVectorPainter
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.unit.dp
import com.shikkhokplus.app.R

/**
 * The frame every screen sits in.
 *
 * **The missing piece, and the reason the app read as unstyled.** The
 * colour, type, spacing and reach scales were all specified and all
 * good — 7:1 contrast chosen for direct sun on a budget LCD, a touch
 * floor of 48dp, a spacing step per stated job. No screen used a
 * `Scaffold`, so none had an app bar, a title, a consistent margin or
 * anywhere for a snackbar to appear. A page of stacked default
 * controls reads as old whatever its palette is.
 *
 * **One title, one margin, a width that suits the content.** A form at
 * full width on a tablet gives lines nobody wants to read and buttons
 * stretched to the edges, so this scaffold holds its column to a
 * readable measure by default ([ContentWidth.Readable]); a list fills
 * the window ([ListScreenScaffold]). On a phone both are the screen.
 *
 * @param title What this screen is, shown in the bar
 * @param modifier The layout modifier
 * @param scrollable Whether the content scrolls. A form must, because
 *   the keyboard takes half the screen; a list must not, because the
 *   list scrolls itself and nesting two scrollers breaks both
 * @param onBack Shows a back arrow calling this, on a pushed screen
 * @param leading Something small before the title — `O1` puts the
 *   logo mark there
 * @param bottomBar The navigation bar, on a screen that is a tab
 *   destination. Empty by default: a screen pushed onto the stack
 *   shows no tabs, because tapping one from there would leave a
 *   half-finished task behind the bar.
 * @param subtitle A line under the title, inside the bar
 * @param actions Icons at the bar's end, such as "Edit batch"
 * @param refreshing Whether a pull-to-refresh is in flight
 * @param onRefresh What pulling down does; null, the default, means the
 *   screen offers no pull-to-refresh
 * @param pinned Content fixed under the bar, on the surface tone, which
 *   the page scrolls beneath — G1's child switcher and header; null for
 *   none
 * @param contentWidth How wide the column may grow on a wide window:
 *   [ContentWidth.Readable] (the default, for forms and reading) or
 *   [ContentWidth.Fill] (for an overview that should use the space)
 * @param snackbarHostState Where this screen's result messages appear
 *   ([ShikkhokSnackbarHost]); null for a screen that shows none
 * @param content The screen's own contents, in a column
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun ScreenScaffold(
    title: String,
    modifier: Modifier = Modifier,
    scrollable: Boolean = true,
    onBack: (() -> Unit)? = null,
    leading: @Composable (() -> Unit)? = null,
    bottomBar: @Composable () -> Unit = {},
    subtitle: String? = null,
    actions: @Composable RowScope.() -> Unit = {},
    refreshing: Boolean = false,
    onRefresh: (() -> Unit)? = null,
    pinned: (@Composable ColumnScope.() -> Unit)? = null,
    contentWidth: ContentWidth = ContentWidth.Readable,
    snackbarHostState: SnackbarHostState? = null,
    content: @Composable ColumnScope.() -> Unit,
) {
    Scaffold(
        modifier = modifier.fillMaxSize(),
        // A tab destination can be a form-shaped screen: the overview
        // scrolls as one column and is still a tab.
        bottomBar = bottomBar,
        snackbarHost = { snackbarHostState?.let { ShikkhokSnackbarHost(it) } },
        topBar = {
            if (pinned == null) {
                ShikkhokTopBar(title, subtitle, onBack, leading, actions)
            } else {
                // **A pinned header is part of the bar** (G1): one white
                // block that stays put while the page scrolls under it.
                Column(Modifier.fillMaxWidth().background(MaterialTheme.colorScheme.surface)) {
                    ShikkhokTopBar(title, subtitle, onBack, leading, actions, MaterialTheme.colorScheme.surface)
                    Column(
                        Modifier
                            .fillMaxWidth()
                            .padding(horizontal = Spacing.screen)
                            .padding(bottom = Spacing.screen),
                        verticalArrangement = Arrangement.spacedBy(Spacing.tight),
                        content = pinned,
                    )
                }
            }
        },
        containerColor = MaterialTheme.colorScheme.background,
    ) { inner ->
        ScreenBody(
            inner = inner,
            scrollable = scrollable,
            refreshing = refreshing,
            onRefresh = onRefresh,
            contentWidth = contentWidth,
            content = content,
        )
    }
}

/**
 * How wide a screen's content column may grow on a wide window.
 *
 * **Width-aware, not one global cap.** v1 held every screen to a 480dp
 * centred column, which left a tablet a narrow strip with wide empty
 * margins (audit P5). A form still wants a readable measure — lines
 * nobody reads and buttons stretched edge to edge are worse — but a
 * list should use the space. On a phone both are simply the screen.
 *
 * @property max The widest the column grows
 */
enum class ContentWidth(val max: Dp) {
    /** Forms and reading: a readable measure, centred. */
    Readable(480.dp),

    /** Lists and overviews: the window, up to the desktop content width. */
    Fill(1280.dp),
}

/**
 * Actions every top-level screen carries at the end of its app bar, after
 * its own: the notifications bell (v2: "consistent in the top app bar on
 * every top-level screen").
 *
 * **Provided by the navigation for a top-level route, not by each
 * screen**, so a tab whose screen has no actions slot still gets the bell
 * and no screen can forget it. A pushed screen is outside the provider and
 * shows nothing extra.
 */
val LocalTopBarActions = staticCompositionLocalOf<@Composable RowScope.() -> Unit> { {} }

/**
 * The frame for a screen whose content is a list.
 *
 * **Separate from [ScreenScaffold] because a `LazyColumn` must own its
 * own scrolling.** Putting one inside a `verticalScroll` column gives
 * it unbounded height: it renders every row at once, which defeats the
 * laziness entirely and throws on some Compose versions rather than
 * merely performing badly. Eleven of this app's screens are lists, so
 * the distinction is worth a second entry point rather than a boolean
 * that is easy to get wrong.
 *
 * The caller supplies the `LazyColumn` itself, because only it knows
 * its keys, its content type and its item layout.
 *
 * @param title What this screen is, shown in the bar
 * @param modifier The layout modifier
 * @param subtitle A count or status under the title, inside the bar,
 *   as the design's `.ab` block draws it
 * @param header Anything fixed above the list — a staleness notice,
 *   say — which does not scroll with it
 * @param bottomBar The navigation bar, on a screen that is a tab
 *   destination. Empty by default: a screen pushed onto the stack
 *   shows no tabs, because tapping one from there would leave a
 *   half-finished task behind the bar.
 * @param onBack Shows a back arrow calling this, on a pushed list —
 *   a batch's roster, a progress series — which had no way back on
 *   screen
 * @param actions Icons at the bar's end
 * @param refreshing Whether a pull-to-refresh is in flight
 * @param onRefresh What pulling down does; null, the default, means the
 *   screen offers no pull-to-refresh
 * @param contentWidth How wide the list may grow on a wide window; a
 *   list fills it by default
 * @param snackbarHostState Where this screen's result messages appear
 *   ([ShikkhokSnackbarHost]); null for a screen that shows none
 * @param content The list, and anything else that scrolls with it
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun ListScreenScaffold(
    title: String,
    modifier: Modifier = Modifier,
    subtitle: String? = null,
    header: @Composable ColumnScope.() -> Unit = {},
    bottomBar: @Composable () -> Unit = {},
    onBack: (() -> Unit)? = null,
    actions: @Composable RowScope.() -> Unit = {},
    refreshing: Boolean = false,
    onRefresh: (() -> Unit)? = null,
    contentWidth: ContentWidth = ContentWidth.Fill,
    snackbarHostState: SnackbarHostState? = null,
    content: @Composable ColumnScope.() -> Unit,
) {
    Scaffold(
        modifier = modifier.fillMaxSize(),
        // **The bottom bar belongs to the Scaffold, not the content.**
        // Placed inside the column it would scroll away with the list,
        // and the list's own bottom inset would be wrong.
        bottomBar = bottomBar,
        snackbarHost = { snackbarHostState?.let { ShikkhokSnackbarHost(it) } },
        // **The count sits INSIDE the bar, under the title.** The
        // design draws `.ab` as one 64dp block holding `.h1` and `.sub`
        // together; as a separate band below the bar it read as a
        // second header rather than part of the first.
        topBar = { ShikkhokTopBar(title, subtitle, onBack, null, actions) },
        containerColor = MaterialTheme.colorScheme.background,
    ) { inner ->
        Refreshable(
            refreshing = refreshing,
            onRefresh = onRefresh,
            modifier =
                Modifier
                    .fillMaxSize()
                    .padding(inner),
        ) {
            Column(
                modifier = Modifier.fillMaxSize(),
                horizontalAlignment = Alignment.CenterHorizontally,
            ) {
                Column(
                    modifier =
                        Modifier
                            .fillMaxSize()
                            .widthIn(max = contentWidth.max)
                            .padding(horizontal = Spacing.screen),
                    verticalArrangement = Arrangement.spacedBy(Spacing.tight),
                ) {
                    header()
                    content()
                }
            }
        }
    }
}

/**
 * The app bar both scaffolds share: title with an optional subtitle,
 * an optional back arrow or leading mark, and optional end actions.
 *
 * @param title What this screen is
 * @param subtitle A line under the title, or null
 * @param onBack Shows a back arrow calling this, or null
 * @param leading Something small before the title, or null
 * @param actions Icons at the bar's end
 * @param containerColor The bar's fill: the page tone, or the surface
 *   when a pinned header continues it
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun ShikkhokTopBar(
    title: String,
    subtitle: String?,
    onBack: (() -> Unit)?,
    leading: @Composable (() -> Unit)?,
    actions: @Composable RowScope.() -> Unit,
    containerColor: Color = MaterialTheme.colorScheme.background,
) {
    // **The title step on a top-level screen, the section step on a
    // pushed one** (declutter type scale). A tab's title names the place
    // and leads the screen; a pushed screen's title is usually a batch or
    // a student's name, which at the title step wraps and crowds the bar.
    val titleStyle =
        if (onBack == null) MaterialTheme.typography.headlineMedium else MaterialTheme.typography.titleLarge
    val subtitleStyle = MaterialTheme.typography.bodySmall
    // **The bar grows with its text.** M3's 64dp holds a 20sp title, not a
    // 26sp one with a subtitle under it, and certainly not at the largest
    // text size. Line heights are in sp, so this follows the phone's font
    // scale and Settings' text size alike, and never shrinks below M3's.
    val barHeight =
        with(LocalDensity.current) {
            val lines =
                (if (title.isNotBlank()) titleStyle.lineHeight.toDp() else 0.dp) +
                    (if (subtitle != null) subtitleStyle.lineHeight.toDp() else 0.dp)
            maxOf(TopAppBarDefaults.TopAppBarExpandedHeight, lines + BAR_TEXT_PADDING)
        }
    TopAppBar(
        expandedHeight = barHeight,
        title = {
            Column {
                // No title on a screen whose pinned header names it (G1).
                if (title.isNotBlank()) {
                    Text(text = title, style = titleStyle, modifier = Modifier.asHeading())
                }
                if (subtitle != null) {
                    Text(
                        text = subtitle,
                        style = subtitleStyle,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                }
            }
        },
        // **A back arrow when the screen was pushed.** A screen reached
        // from a list needs a way out that is not the system gesture
        // alone. `O1` pairs a small mark with the title instead.
        navigationIcon = {
            if (leading != null) leading()
            if (onBack != null) {
                IconButton(onClick = onBack, modifier = Modifier.testTag(TAG_SCAFFOLD_BACK)) {
                    // **An inline vector, not a Material icon.**
                    // `material-icons-extended` is not a dependency, and
                    // adding it would mean regenerating the Gradle
                    // lockfile and its checksums for one arrow.
                    BackArrow(contentDescription = stringResource(R.string.action_back))
                }
            }
        },
        actions = {
            actions()
            // The bell, on a top-level screen (LocalTopBarActions).
            LocalTopBarActions.current(this)
        },
        colors =
            TopAppBarDefaults.topAppBarColors(
                // The page tone, not a raised surface: this design
                // carries depth as tone and has no elevations outside
                // bottom sheets.
                containerColor = containerColor,
                titleContentColor = MaterialTheme.colorScheme.onSurface,
                navigationIconContentColor = MaterialTheme.colorScheme.onSurface,
                actionIconContentColor = MaterialTheme.colorScheme.onSurface,
            ),
    )
}

/**
 * The content column, shared by both scaffold shapes.
 *
 * @param inner The scaffold's own insets
 * @param scrollable Whether to wrap in a scroller
 * @param refreshing Whether a pull-to-refresh is in flight
 * @param onRefresh What pulling down does, or null for none
 * @param contentWidth How wide the column may grow
 * @param content The screen's contents
 */
@Composable
private fun ScreenBody(
    inner: PaddingValues,
    scrollable: Boolean,
    refreshing: Boolean,
    onRefresh: (() -> Unit)?,
    contentWidth: ContentWidth,
    content: @Composable ColumnScope.() -> Unit,
) {
    val outer =
        Modifier
            .fillMaxSize()
            .padding(inner)
    val inner2 =
        Modifier
            .fillMaxWidth()
            // Holds a form at a readable measure on a tablet and does
            // nothing on a phone.
            .widthIn(max = contentWidth.max)
            .padding(horizontal = Spacing.screen)
            // With pull-to-refresh, the scroller fills the height so a
            // pull that starts below short content still reaches it.
            .let { if (onRefresh != null) it.fillMaxHeight() else it }

    Refreshable(refreshing = refreshing, onRefresh = onRefresh, modifier = outer) {
        Column(
            modifier = Modifier.fillMaxSize(),
            horizontalAlignment = Alignment.CenterHorizontally,
        ) {
            Column(
                modifier =
                    if (scrollable) {
                        inner2.verticalScroll(rememberScrollState())
                    } else {
                        inner2
                    },
                verticalArrangement = Arrangement.spacedBy(Spacing.screen),
                content = content,
            )
        }
    }
}

/**
 * Wrap a screen body in pull-to-refresh when the screen offers one.
 *
 * **Opt-in per screen.** A screen with no `onRefresh` gets a plain box
 * and lays out exactly as before. Pulling only means something where
 * the data can change while the person watches — a payment arriving, a
 * due being cleared — which is the five screens that pass it: Today,
 * Verify, Dues, the guardian's home and the inbox. There is no push
 * yet, only a 15-minute unread poll, so this is how a teacher waiting
 * for a bKash payment checks now.
 *
 * The gesture starts from scrollable content. Screens whose empty or
 * caught-up state is a short fixed column make that column scrollable
 * for this reason, so "nothing waiting yet" — the state a person is
 * most likely to pull on — is not the one that ignores them.
 *
 * @param refreshing Whether a refresh is in flight
 * @param onRefresh What a pull does, or null for no pull-to-refresh
 * @param modifier The body's size and padding
 * @param content The body
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun Refreshable(
    refreshing: Boolean,
    onRefresh: (() -> Unit)?,
    modifier: Modifier,
    content: @Composable () -> Unit,
) {
    if (onRefresh == null) {
        Box(modifier) { content() }
    } else {
        PullToRefreshBox(
            isRefreshing = refreshing,
            onRefresh = onRefresh,
            modifier = modifier.testTag(TAG_PULL_TO_REFRESH),
        ) {
            content()
        }
    }
}

/** The scaffold's back arrow. Not user-visible text. */
const val TAG_SCAFFOLD_BACK: String = "scaffold_back"

/** The pull-to-refresh container, present only on screens that offer one. */
const val TAG_PULL_TO_REFRESH: String = "pull_to_refresh"

/**
 * A back arrow, drawn rather than imported.
 *
 * `autoMirrored` so it points the other way in a right-to-left locale.
 *
 * @param contentDescription What TalkBack announces
 */
@Composable
internal fun BackArrow(contentDescription: String) {
    Icon(
        painter =
            rememberVectorPainter(
                ImageVector.Builder(
                    defaultWidth = 24.dp,
                    defaultHeight = 24.dp,
                    viewportWidth = 24f,
                    viewportHeight = 24f,
                    autoMirror = true,
                ).apply {
                    addPath(
                        pathData =
                            PathData {
                                moveTo(20f, 11f)
                                horizontalLineTo(7.83f)
                                lineTo(13.42f, 5.41f)
                                lineTo(12f, 4f)
                                lineTo(4f, 12f)
                                lineTo(12f, 20f)
                                lineTo(13.41f, 18.59f)
                                lineTo(7.83f, 13f)
                                horizontalLineTo(20f)
                                close()
                            },
                        fill = SolidColor(Color.Black),
                    )
                }.build(),
            ),
        contentDescription = contentDescription,
        tint = MaterialTheme.colorScheme.onSurface,
    )
}

/** Space above and below the bar's title block. */
private val BAR_TEXT_PADDING = 12.dp
