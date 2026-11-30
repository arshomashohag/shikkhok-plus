package com.shikkhokplus.app.navigation

import com.shikkhokplus.app.core.session.Lens
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertTrue

/**
 * Where each lens lands, and what its bar reaches.
 *
 * **The gap this closes.** Every signed-in person was sent to
 * `Batches`, whose endpoint requires a `TeacherLens` — so the app
 * opened on an endpoint that refused two of its three audiences, and
 * nothing failed loudly enough to notice.
 */
class LensRoutingTest {

    private val everyLens = listOf(Lens.TEACHER, Lens.CLASS_TEACHER, Lens.STUDENT, Lens.GUARDIAN, null)

    @Test
    fun `a centre teacher lands on their assigned classes`() {
        assertEquals(Destination.MyClasses.route, homeFor(Lens.CLASS_TEACHER))
    }

    @Test
    fun `a teacher lands on Today, the first tab`() {
        // **Changed deliberately by the v2 design.** A teacher used to
        // land on Batches while the bar's first tab was Today, so Back
        // from any tab popped to Batches (audit P12). The start
        // destination and tab 1 now agree.
        assertEquals(Destination.Today.route, homeFor(Lens.TEACHER))
        assertEquals(homeFor(Lens.TEACHER), routesFor(Lens.TEACHER).first())
    }

    @Test
    fun `a teacher's bar is Today, Batches, Students, Money and More`() {
        // v2, as the web's shell/nav.ts: Money replaces Dues and opens on
        // the payments to verify.
        assertEquals(
            listOf(
                Destination.Today.route,
                Destination.Batches.route,
                Destination.Students.route,
                Destination.Verify.route,
                Destination.Profile.route,
            ),
            routesFor(Lens.TEACHER),
        )
    }

    @Test
    fun `the Money tab stays lit on each of its three segments`() {
        val money = routesFor(Lens.TEACHER).indexOf(Destination.Verify.route)
        listOf(Destination.Verify.route, Destination.Dues.route, Destination.Collections.route).forEach {
            assertEquals(money, tabIndexOf(Lens.TEACHER, it), "$it does not light Money")
        }
        // Only for a teacher: no other lens has a Money tab.
        assertEquals(-1, tabIndexOf(Lens.STUDENT, Destination.Dues.route))
    }

    @Test
    fun `every top-level route of a lens is a tab or a Money segment`() {
        everyLens.forEach { lens ->
            topLevelRoutesFor(lens).forEach { route ->
                assertTrue(tabIndexOf(lens, route) >= 0, "$route is top-level for $lens but lights no tab")
            }
        }
    }

    @Test
    fun `students and guardians have a Fees tab between home and More`() {
        // v2: paying was buried; Fees is a first-class tab for families.
        assertEquals(
            listOf(Destination.MyBatches.route, Destination.FamilyFees.route, Destination.Profile.route),
            routesFor(Lens.STUDENT),
        )
        assertEquals(
            listOf(Destination.GuardianHome.route, Destination.FamilyFees.route, Destination.Profile.route),
            routesFor(Lens.GUARDIAN),
        )
    }

    @Test
    fun `a person with no role yet has Invitations and More`() {
        // Audit P2: More (log out, settings, help, delete account) was
        // unreachable for a lens-free person.
        assertEquals(listOf(Destination.Invitations.route, Destination.Profile.route), routesFor(null))
    }

    @Test
    fun `a guardian lands on their children, never on a teacher screen`() {
        // `/v1/batches` resolves a TeacherLens and refuses a guardian.
        val home = homeFor(Lens.GUARDIAN)
        assertEquals(Destination.GuardianHome.route, home)
        assertTrue(home != Destination.Batches.route)
    }

    @Test
    fun `a student does not land on a teacher screen`() {
        assertTrue(homeFor(Lens.STUDENT) != Destination.Batches.route)
    }

    @Test
    fun `a student lands on their own batches`() {
        assertEquals(Destination.MyBatches.route, homeFor(Lens.STUDENT))
    }

    @Test
    fun `no lens lands somewhere that works without one`() {
        // **The fresh-signup case.** Invitations is lens-exempt on the
        // server for exactly this reason [BR1.3]: it is the route that
        // REPORTS which seats exist, so requiring a lens would mean
        // needing one to find out you have none.
        assertEquals(Destination.Invitations.route, homeFor(null))
    }

    @Test
    fun `every lens has a home that is one of its own tabs`() {
        // A home outside the bar leaves the first screen with no tab
        // highlighted, which reads as a broken bar.
        everyLens.forEach { lens ->
            assertTrue(
                homeFor(lens) in routesFor(lens),
                "the home for $lens is not in its own bar",
            )
        }
    }

    @Test
    fun `every bar can reach the profile`() {
        // Profile is where account deletion and switching live, so a
        // lens that could not reach it would strand someone.
        everyLens.forEach { lens ->
            assertTrue(
                Destination.Profile.route in routesFor(lens),
                "$lens cannot reach the profile",
            )
        }
    }

    @Test
    fun `no bar offers the same route twice`() {
        everyLens.forEach { lens ->
            val routes = routesFor(lens)
            assertEquals(
                routes.size,
                routes.toSet().size,
                "$lens has a duplicated tab",
            )
        }
    }

    @Test
    fun `only a teacher's bar offers teacher-only screens`() {
        // **The containment check.** Batches, Overview and Dues all
        // resolve a TeacherLens; offering one on another lens's bar
        // would put a guaranteed refusal one tap from the home screen.
        val teacherOnly =
            setOf(
                Destination.Batches.route,
                Destination.Today.route,
                Destination.Dues.route,
            )

        listOf(Lens.CLASS_TEACHER, Lens.STUDENT, Lens.GUARDIAN, null).forEach { lens ->
            val offending = routesFor(lens).filter { it in teacherOnly }
            assertEquals(emptyList(), offending, "$lens is offered $offending")
        }
    }

    @Test
    fun `a tab index round-trips to its own route`() {
        // The bar and the routes are paired BY POSITION, so index 2 in
        // one must be index 2 in the other. This is the pairing that
        // breaks silently: a mismatch opens the wrong screen rather
        // than failing.
        everyLens.forEach { lens ->
            routesFor(lens).forEachIndexed { index, route ->
                assertEquals(
                    index,
                    tabIndexOf(lens, route),
                    "$lens tab $index does not round-trip",
                )
            }
        }
    }

    @Test
    fun `a route outside the bar highlights nothing`() {
        // Correct for a pushed screen that happens to render a bar:
        // highlighting a tab the person is not on would be a lie.
        assertEquals(-1, tabIndexOf(Lens.STUDENT, Destination.Batches.route))
    }

    @Test
    fun `every tab route is a registered destination`() {
        // A bar entry pointing at a route no destination declares is
        // a tab that does nothing when tapped.
        val declared =
            Destination::class.java.declaredClasses
                .mapNotNull { nested ->
                    runCatching { nested.getDeclaredField("INSTANCE").get(null) }
                        .getOrNull() as? Destination
                }
                .map { it.route }
                .toSet()

        everyLens.forEach { lens ->
            routesFor(lens).forEach {
                assertTrue(it in declared, "$it is not a declared destination")
            }
        }
    }
}
