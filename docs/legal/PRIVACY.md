# ShikkhokPlus Privacy Policy

**Last updated: 19 November 2026**

ShikkhokPlus (`com.shikkhokplus.app`) helps private tutors in
Bangladesh manage their classes — attendance, marks and fees — and
lets students and guardians see their own records.

This policy describes what the app collects, why, and what happens
when you delete your account. It is written against the actual
database schema rather than in the abstract, so what it says and what
the code does cannot drift apart.

**Contact:** shohagsiraj.ru@gmail.com

---

## The short version

- We collect your **phone number** or **email address** (or both),
  a **password** you choose (stored only as a one-way hash), your
  **name**, and the class
  records a teacher enters about a student — attendance, marks and
  fee payments.
- We do **not** collect any device or advertising identifier, we do
  **not** use analytics or advertising SDKs, and we do **not** sell
  or share your data with anyone.
- A teacher **cannot** see anything a student or guardian writes
  about themselves, and the database enforces that boundary, not our
  good intentions. Where join requests are offered, a request a
  guardian chooses to send is the exception: it reaches the teacher or
  centre it was sent to, and our application, not the database, keeps
  it to them.
- Where reviews are offered on our public hub, only a **verified
  guardian** can review a class their child attends. A review shows a
  star rating, any words you add, how long your child has been enrolled
  and the month it was published — **never your name or your
  child's** — and only after we have checked it. The words you write are
  read by a moderator, who rejects anything that names or could identify
  a child. You can delete it at any time.
- Where join requests are offered on our public hub, a parent or
  guardian can ask a teacher or coaching centre to take their child
  into a class. Only that teacher, or the centre's managers, see the
  request, and your phone number or email address only if you choose
  to share it. You can withdraw it at any time, and it is deleted after
  90 days in any case.
- On our public hub you can find classes near you. If you choose
  **Use my location**, your browser's location is rounded to about a
  kilometre **on your device** before it is used, and it is **never
  stored**. A teacher's place on the map is a square of about 500
  metres they chose, never an address. The map is served by us, not by
  a map company.
- You can delete your account from inside the app, or from a web page
  without installing anything.

---

## What we collect

### When you sign in

| Data | Why |
|---|---|
| Phone number or email address | It is your account identity. You can sign up with either and add the other later. Teachers find students and guardians by phone number, so a student or guardian who signs up with an email sees their classes once they add their phone number. |
| Password | You sign in with it. We store only a one-way scrypt hash, never the password itself, and we cannot read it. |
| One-time code | Sent by SMS or by email to prove the number or address is yours, when you sign up, when you add a number or address, and when you forget your password. |

**You type your phone number.** The app never reads it from your SIM
or your device, and it never requests permission to read your SMS
messages. The one-time code is filled in automatically using Android's
SMS Retriever API, which lets the app read only our own message and
nothing else in your inbox.

The one-time code is stored only as an irreversible hash, as your
password is, and is deleted after a short period. We never log either.

### When you use the app

| Data | Who enters it | Who can see it |
|---|---|---|
| Your own name and photo | You | Only you |
| Class name, schedule, fee amount | The teacher | The teacher, and enrolled students |
| Attendance and marks | The teacher | The teacher, and the student concerned |
| Fee payments and claims | The teacher and the student | Both parties to that fee |
| A review of a class on the public hub: a star rating and any words you add | A verified guardian of a student in that class, only if they choose to | Anyone, once we have checked it and the class has at least three published reviews; never with the guardian's name (see "Reviews" below) |
| A reply to a review | The teacher or centre that runs the class | Anyone, with the review, once we have checked it |
| Your interest in a class on the public hub: that you are interested, and the phone number on your account | A signed-in parent or guardian, only if they choose to | Only the teacher of that class, or the managers of the centre; never public, and never us (see "Interest in a class" below) |
| A class's public listing: its title, description, classes, subjects, how it is taught, whether admissions are open, and, only if the teacher chooses, its fee, weekly times and seat counts | The teacher or centre that runs the class, only if they choose to publish it | Anyone, while it is published (see "Seat counts" below) |
| A request to join a class on the public hub: the student's name and class, and any message you add | A signed-in parent or guardian, only if they choose to | Only the teacher it was sent to, or the managers of the centre; your phone number or email address only if you choose to share it; never public, and never us (see "Join requests" below) |

### What we deliberately do not collect

This is not a list of things we have not got round to. Each is
blocked by an automated check that fails our build:

- **No advertising ID (AAID)**, and the app does not declare the
  permission that would allow one.
- **No device identifiers** — no IMEI, no SIM serial, no Android ID,
  no MAC or Wi-Fi address, no hardware serial.
- **No location**, at any precision.
- **No contacts, files, camera or microphone access**, and no access to
  your photos beyond a picture you choose yourself: a profile picture, or,
  for a teacher or centre, a photo you pick to add to your public listing.
- **No analytics or crash-reporting SDK** that transmits any of the
  above.

We verify this on every release by scanning the built app for those
identifiers, and by checking the final permission list against an
approved set. The only permission that grants the app access to
anything is **internet access**. The list may also contain a
self-scoped entry that Android libraries define on our own app — these
grant nothing and exist to stop other apps talking to ours.

---

## Children's data

ShikkhokPlus is used by school-age students, so children's data is
central rather than incidental.

- A child's record is created by their **teacher**, in the course of
  running a class the family has enrolled in.
- A guardian can be linked to a child's account and can see that
  child's attendance, marks and fees.
- **We show no advertising**, of any kind, to anyone.
- **We do not profile** children or build behavioural models.
- There is no messaging between users, with one exception where join
  requests are offered on the public hub: a parent or guardian can send
  a teacher or centre a request to join a class, with a short message of
  their own, and the only thing that comes back is one of three fixed
  answers, never words the teacher writes (see "Join requests" below).
  A teacher or centre may choose to publish a public listing, with
  photos they upload; each photo is reviewed by us before anyone else
  can see it, is re-encoded with its EXIF data and location removed,
  and is deleted with the teacher's account. A listing may also say how
  many seats a class has and how many are free, if the teacher chooses
  (see "Seat counts" below). **No student is ever shown on a public page,
  no photo of a student is published, and a guardian appears only as the
  unnamed author of a review they chose to write.**

If you are a parent or guardian and want to see, correct or delete
your child's data, contact us at the address above. If you believe a
child's data is in the app without a guardian's knowledge, tell us and
we will remove it.

### Seat counts

A teacher or centre with a public listing may choose to show how many
seats a class has and how many of them are free, and the day they last
changed those numbers. **Both numbers are typed by the teacher.** They
are never counted from the students enrolled in the class, so nothing
about any student, not even how many there are, is read to produce
them, and they can be wrong if the teacher has not updated them. They
are shown only while the teacher has chosen to show them and the
listing is published, and they go with the listing.

### Reviews

Where reviews are offered on the public hub, a guardian may review a
class their child attends. Students cannot write reviews.

- **Who can write one.** Only a **verified guardian**: someone linked to
  a student in that class, who accepted that link, whose child joined
  the class at least 30 days ago and has attended at least four of its
  sessions, and, if the child has left, left it no more than 180 days
  ago. Nobody who runs or teaches the class can review it. One review per
  guardian per class.
- **What it holds.** A star rating from 1 to 5, and optional words of up
  to 1,000 characters. Words containing a phone number or a web address
  are refused.
- **What is shown publicly.** The rating, the words, a label such as
  "Verified guardian · enrolled 6–12 months", and the month and year it
  was published. **Never a name or an initial, never your child's
  school class, and never the day** it was written or published.
  Nothing is shown — no review, no average and no count — until a class
  has at least **three** published reviews.
- **Checked before it appears.** We read every review before it is
  public; our moderators see it with an opaque reference in place of
  your name, never your name or phone number. Approved reviews are
  published once a week, so the date cannot be matched to the day you
  wrote it. Editing a review, which you can do for 30 days, sends it
  back to be checked.
- **The teacher sees it as the public does.** We never tell a teacher
  who wrote a review. The teacher or centre that runs the class may
  write one reply to it, which we also check before it appears. They
  cannot hide or delete a review.
- **Reporting.** Anyone signed in to ShikkhokPlus can report a review
  or a reply. A report that it puts a child at risk or reveals personal
  information takes it down at once while we look at it, unless the
  report comes from the teacher or centre that runs the class.
- **Deleting it.** You can delete your review at any time. Deletion is
  total: the review, the teacher's reply to it and every report about
  either are removed. Your reviews are also deleted with your account.
  Reviews of a solo teacher's classes are deleted when that teacher
  deletes their account, which deletes their public listing with them;
  a coaching centre's listing, and the reviews on it, stay with the
  centre.

### Join requests

Where join requests are offered on the public hub, a parent or guardian
can ask a teacher or coaching centre with a public listing to take their
child into a class. A teacher or centre chooses whether to accept
requests at all.

- **Who can send one.** Someone signed in to ShikkhokPlus who confirms,
  on that request, that they are the child's parent or guardian and aged
  18 or over. Nobody can send one to a listing they run. You can have
  one open request with each teacher or centre at a time.
- **What it holds.** The student's name as you type it, their school
  class as you choose it from a list, a message of up to 300 characters
  if you add one, the class it is about if you picked one, whether you
  chose to share your contact, the account that sent it, whether it is
  open or answered, the teacher's answer, and when it was sent and when
  it was answered. A message or name containing a phone number or a web
  address is refused.
- **What the teacher sees.** The teacher, or each manager of the centre
  and nobody else who works there, sees the student's name as you typed
  it, their school class as you chose it, your message, the class it is
  about, and when it was received. Never your own name, your username, your address or
  anything in your profile.
- **Your contact.** The teacher sees your phone number or email address
  only if you choose **Share**, which you decide on each request. If you
  share, they see the phone number on your account, or your email
  address if your account has no phone number. It is read from your
  account while the request exists, not copied into it, so it is gone
  when the request is. If you do not share, they see neither. Once a
  teacher has seen your number we cannot make them forget it: if they
  add your child to a class from your request, the name and number they
  enter become part of their own record of that class, like any a
  teacher types ("What we keep" below), and your child's place starts
  as an invitation you can decline.
- **The answer.** The teacher answers with one of three fixed replies —
  your child is being added, there is no place for now, or call the
  number on their listing — which reaches your inbox. They cannot write
  to you through it, and nothing in a request reaches a student's
  account.
- **Not public, and not seen by us.** A request is never shown on any
  public page, and there is no administrator view of join requests: our
  moderators never see one.
- **Withdrawing it.** You can withdraw a request at any time, answered
  or not, and withdrawal is total: the request and every inbox notice
  about it, the teacher's and yours, are deleted, and your contact goes
  with them.
- **How long.** Every request is deleted 90 days after it was sent,
  answered or not. It is also deleted when you delete your account, and
  when a solo teacher you sent it to deletes theirs. If join requests
  are switched off, you can still see and withdraw the ones you sent,
  and they are still deleted after 90 days.

### Interest in a class

Where join requests are offered, a parent or guardian can also tell a
teacher or centre that they are interested in one of its listed classes,
even a full one, so the teacher can call them when a place opens. It is
offered on the same listings as join requests, and follows the same
rules, with these differences:

- **Nothing is typed.** An interest holds the class, the account that
  shared it, and when; no child's name, no class level, no message. You
  confirm, on each one, that you are a parent or guardian aged 18 or
  over.
- **Your phone number is always shared**, because that is what an
  interest is: the teacher, or each manager of the centre, sees the
  phone number on your account. It is read from your account while the
  interest exists, not copied into it. An account with no phone number
  cannot share an interest. The teacher never sees your name or anything
  in your profile.
- **The teacher contacts you outside the app**, by calling or messaging
  the number. They can mark an interest done once they have; we do not
  tell you, and you can still see it, as "seen", until it is deleted.
- **Withdrawing it, and how long.** You can take an interest back at any
  time from your join requests, and it is deleted completely, with every
  notice about it. Every interest is deleted 90 days after you shared it,
  and with your account, as a join request is. Never public, and never
  seen by us.
- **"A seat is open."** The teacher can tell you, once per interest,
  that a place has opened. You receive a fixed notice in your inbox
  naming the class: the teacher cannot write anything in it, so no
  words of theirs reach you through the hub. Contacting them is then up
  to you. Both of you see the day it was sent; it is deleted with the
  interest.

### Page views

We count how many times each public hub page — a teacher's or centre's
page, and each of its class pages — is opened, so the teacher or centre
can see whether its listing is being found. **We count, and that is
all:**

- **One number per page per day.** Opening a page adds one to that
  page's count for the day. We do not record who opened it: no IP
  address, no cookie, no device, no browser details, no account and no
  page you came from are stored with the count, or anywhere else because
  of it.
- **How it is counted.** Each public page includes a tiny invisible
  image, and loading it adds the view; nothing runs in your browser and
  nothing is stored on your device. Like every hub page, loading it
  counts against the short limit on how many hub pages one network may
  open in a minute, which protects the site and is cleared within
  minutes.
- **Only the teacher or centre sees them**, for its own pages, as totals
  for the last 7 and 30 days. Counts are never shown on a public page and
  never used to order search results.
- **Kept 12 months.** Each day's count is deleted after twelve months. A
  teacher's own preview of their listing is not counted.

### Finding classes near you, and the map

- **Where a teacher teaches.** A teacher or centre may give a place for
  their listing. We store only the square of about 500 by 500 metres
  that the place falls in, never the point they gave, so a teacher who
  teaches at home does not publish their home. Distances and map pins
  are measured from the middle of that square. A listing without a
  place is found by its area as before.
- **Your location, if you choose "Use my location".** Your browser asks
  your permission first. The location is rounded to two decimal places
  (about a kilometre) **on your device**, then sent in the address of
  the search page so we can work out distances. We do not store it, it
  is not linked to any account, and it is never written to a log. Our
  web cache may keep a copy of that search page, for that rounded
  location, for a few minutes, so the next person searching from the
  same square gets it faster; the copy records nothing about who asked.
  You can always search by district and area instead.
- **The map.** The map's pictures, its code and the pins all come from
  our own website. No map company is contacted when you open it, so
  none learns what you looked at. The map data is from OpenStreetMap.
- **Filters** by day, time of day and fee use only what each teacher
  chose to publish, and store nothing about your search.

### What a class is studying now

A teacher or centre may choose, for each class, to show what it is
studying now: the topic they last recorded for a class that took place,
and the month. It is off unless they turn it on, and they see what it
would show before they do. It never shows the day, the attendance or
any other record, and a topic that contains a phone number is never
shown. Teachers are asked never to write a student's name in a topic
while this is on, and the page can be reported like any other.

---

## Who can see what

The separation below, except for join requests, is enforced by the
database itself — by row-level security policies and by the fact that
a teacher's view of the data is built from different tables than a
student's. It is not a filter in application code that someone could
forget to apply.

**A teacher can see** their own classes, the students enrolled in
them, and the attendance, marks and fees they themselves recorded. A
teacher or centre that runs a class also sees its published reviews,
exactly as the public sees them, and never who wrote one.

**A teacher cannot see** a student's own profile, a guardian's
details, or anything a student or guardian writes about themselves.

**A student or guardian can see** their own profile, their own
attendance, marks and fees, and the join requests they have sent.

**Join requests are kept apart differently.** Where join requests are
offered, a request a guardian chooses to send is the one exception to
what a teacher cannot see: the teacher or centre it is sent to sees
what it says, and the guardian's phone number or email address only if
they chose to share it (see "Join requests" above). That is enforced by
our application's queries, which read a request only for the teacher or
centre it was sent to and for the guardian who sent it, and not by the
database's row-level security described above.

**Nobody else can see anything.** There is no administrator view of
student data. Our own operational access is limited to information
about teachers and coaching centres — a teacher's or centre's name,
which of our apps its people use, when it joined and when it was last
signed in — to the questions someone asks us in the Help centre, and to
what someone submits for publication on the public hub: listing text,
photos, reviews, replies and reports. Join requests are not among them:
they are never published, and we have no view of them. The app charges
nobody, so there is no plan or payment information to see. Our
moderators see a review, a reply or a report with an opaque reference
in place of its author, never a name or phone number.

---

## What we keep, and what deletion removes

The section below is **generated from the application's own data rules**
rather than written alongside them. Every row states what the code
actually does, and our build fails if the two stop matching.

<!-- BEGIN GENERATED: governance manifest -->

> This section is generated from the application's own data
> rules. If the code changes and this text is not regenerated,
> our build fails. It cannot quietly describe an older version.

### Deleted outright when you delete your account

| Data | Removed anyway after |
|---|---|
| A complaint you filed about something on the public hub | no time limit |
| A place a teacher accepts payment, such as a number | no time limit |
| A record that a teacher sent a fee reminder | 12 months |
| A request to join a class that you sent to a teacher or centre: the student's name and class, any message, and whether you chose to share your phone number or email address | 90 days |
| A review you wrote of a class on the public hub, with its star rating | no time limit |
| A sign-up form you submitted, kept until you enter the code we sent | 48 hours |
| A solo teacher's answers to whether the public hub brought them a student | no time limit |
| A teacher's reply to a review on the public hub, removed with the review | no time limit |
| Failed and successful sign-in attempts | 7 days |
| Messages in your in-app inbox, such as a fee reminder | 12 months |
| One-time sign-in codes, stored only as hashes | 7 days |
| Photos a solo teacher uploaded for their public hub pages, and their descriptions | no time limit |
| Questions you asked us in the Help centre | no time limit |
| Session tokens, stored only as hashes | 30 days after it expires |
| Test-only message records, never used in production | 7 days |
| The messages in your Help centre questions, yours and our replies | no time limit |
| The phone number or email address you chose to leave when you reported a public hub page without signing in | 90 days |
| What a solo teacher chose to publish about one of their classes on the public hub | no time limit |
| What a solo teacher chose to publish about themselves on the public hub | no time limit |
| Which app you use (Android or web), its version, and when you last used it | no time limit |
| Which classes you have hidden from your own view | no time limit |
| Your authenticator recovery codes, stored only as hashes | no time limit |
| Your authenticator-app setup, with its secret encrypted, if you turned it on | no time limit |
| Your own name, photo and address | no time limit |
| Your phone number, username and account record | no time limit |

### Kept even after you delete your account, because the same record is someone else's too

| Data | Removed anyway after |
|---|---|
| A changed or deleted username, held for 30 days so nobody else can take it, stored only as a keyed digest | 30 days, when the hold expires |
| A class a teacher runs | no time limit |
| A class that was held, on a date | no time limit |
| A class's weekly timetable | no time limit |
| A coaching centre's monthly salary record for each person it pays | no time limit |
| A coaching centre's record of its managers and teachers: the name and number it entered, and their role | no time limit |
| A coaching centre's record of the people it employs: name, phone, email, address, role and pay terms, entered by its manager | no time limit |
| A note a teacher posted to a class | no time limit |
| A payment you reported, and the teacher's decision on it | no time limit |
| A payment you reported, grouped across your children | no time limit |
| A record that a teacher's entry was received | no time limit |
| A sign-in audit record carrying no name or code | 12 months |
| A student's exam result | no time limit |
| A student's place in a class, including the name the teacher typed | no time limit |
| A subject within a class | no time limit |
| A teacher's record of a student: the name and numbers the teacher typed | no time limit |
| Amounts charged, paid and waived | no time limit |
| Amounts charged, paid and waived for exam and other fees | no time limit |
| An exam a teacher set | no time limit |
| An exam or other fee a teacher raised, with its due date | no time limit |
| Bonuses and deductions on a coaching centre's salary record | no time limit |
| The link between a class and the teacher who runs it | no time limit |
| The record that a fee was due for a month | no time limit |
| The record that a student was asked to pay an exam or other fee | no time limit |
| What a teacher recorded spending, such as on printing or rent | no time limit |
| Whether a student attended a class | no time limit |

### Not about you, and not changed when you delete your account

These records are about how the service itself is running, not about any person. They hold no name, no phone number and nothing you wrote, and they are not linked to your account, so there is nothing in them for a deletion request to remove. We say so here rather than leaving them off the page: the counters below are what stop somebody flooding a phone number with sign-in codes, and clearing them on request would turn account deletion into a way of switching that protection off. Where the table below gives a time, the record clears itself after it; where it says there is no time limit, it is one line per scheduled job, overwritten on each run rather than appended to, so it never grows with the people using the service.

| Data | Removed anyway after |
|---|---|
| A coaching centre's names for the places its classes meet | no time limit |
| A record that moderation acted on a hub listing, photo, review, reply or report; it holds no free text and names nobody | 12 months |
| Addresses of public hub pages we asked our web cache to forget after a page was taken down; they name nobody | 7 days |
| Counters that limit sign-in attempts | 48 hours |
| How many times each public hub page was opened on each day: one number per page per day, which names nobody and records nothing about the person who opened it | 12 months |
| Instructions to delete the image files of a photo that was taken down or deleted; they name nobody | 7 days |
| The fixed list of Bangladesh divisions, districts, upazilas, city corporations and metropolitan thanas | no time limit |
| When our scheduled jobs last ran; it names nobody | no time limit |

**The name a teacher typed for you stays in that teacher's record.** When a teacher invites someone to a class they enter a name for that place themselves. That name belongs to the teacher's own record of the class, so it remains after you delete your account -- and it remains even if you declined the invitation and never used the app. It is not shown to anyone but that teacher. If you want it removed, contact us at the address at the top of this page and we will raise it with the teacher concerned.

**A teacher's classes stay with their students.** If you are a teacher and delete your account, your sign-in, your own name and address are removed, and so are your name and payment number on each of your classes. The classes themselves stay as read-only history for your students and their guardians: their record of who came to each class, their results and fee records are theirs too. No new fees fall due on those classes, and amounts already recorded as owed stay on the records, where nobody can collect them.

**A coaching centre's public listing stays with the centre.** If you are a manager of a coaching centre and delete your account, what the centre published on the public hub -- its own page, its class pages and their photos, and its replies to reviews -- and its answers to whether the hub brought it students are kept, because they belong to the centre and not to you, and the centre's other managers may still run it. Your own account is removed as described above. A solo teacher's public listing is not kept: it is deleted with their account.

<!-- governance manifest digest: a24daa35e40cbd3a187172a333bad9ce287a0ab873de0c6e62b52d8bc1c07c2f
     Covers every disposition, retention class and basis, so a
     change to any of them fails the drift gate even when it
     does not alter the text above. Regenerate; do not edit. -->
<!-- END GENERATED: governance manifest -->

---

## Deleting your account

**In the app:** Settings → Delete account.

**Without the app:** visit the deletion page linked from our Play
Store listing. You do not need to reinstall anything.

Either route asks you to confirm by signing in, so nobody else can
delete your account.

### What is deleted, exactly

This is the part most policies leave vague, and the part that matters
most. Deletion is not instant-everything: a teacher's record of a
class they taught is also their own business record.

**The precise answer, per kind of data, is in "What we keep, and what
deletion removes" above** — and it is generated from the code rather
than written here, so it cannot drift away from what actually happens.
This section explains the reasoning behind it.

**Why some records stay.** Attendance, marks and fee entries are
simultaneously your personal data and the teacher's record of a class
they ran and were paid for. Erasing them would rewrite a teacher's
attendance history and fee ledger — including payments already settled.
Keeping those entries, while removing everything of yours that we hold
on our own account, is how we honour your erasure right without
destroying someone else's records.

If you want entries like those removed as well, ask us and we will
discuss it with the teacher concerned.

---

## Where your data lives

On servers operated by Amazon Web Services. The database is encrypted
at rest, and all traffic between the app and our servers uses HTTPS.

We use two third-party services to send one-time codes, and each
receives only what it needs to send one:

- an SMS gateway in Bangladesh, which receives your phone number and
  the code;
- Amazon Simple Email Service (part of Amazon Web Services, which
  already hosts our servers), which receives your email address and
  the code.

Neither receives anything else.

---

## Your rights

You can ask us to show you the data we hold about you, correct
anything wrong, delete your account, or export your records. Email the
address at the top of this page. We will respond within 30 days.

If you are in a jurisdiction with specific data-protection rights
(such as the UK or EU), those rights apply and this policy does not
limit them.

---

## Changes to this policy

We will update this page and change the date at the top. For a change
that materially affects what we collect or who can see it, we will
also notify you in the app before it takes effect.

---

## Security

- Phone numbers, email addresses, passwords and one-time codes never
  appear in our logs.
- Passwords, one-time codes and session tokens are stored only as
  irreversible hashes.
- Access to production data is restricted, named and logged.
- We never copy records containing a child's details into any external
  tool.
