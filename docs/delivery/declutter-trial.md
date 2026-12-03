# Declutter trial: can people still find what they need?

**What this checks.** The declutter work (PRs #96–#103) took explanations off
the main screens: some moved behind an "i", some went because another line
already said them. The clutter budget proves the screens got calmer. It
cannot prove nobody now gets lost. This trial asks that one question, with
the people the app is for.

**Who.** Two or three teachers and two or three guardians. At least one of
each reads Bangla by preference. Nobody who helped build the app.

**Phone.** A low-end Android phone, in Bangla. Run the guardian tasks once at
the default text size and once at the largest size in Settings.

**Build.** The APK from the `release-android` workflow's artifact
(`shikkhokplus-<version>.apk`), signed into a staging account with sample
data: one batch with a few seats not yet accepted, a few late payers, and one
payment of each kind waiting (one that matches, one short, one cash), plus a
guardian whose payment is being checked.

## How to run it

Read each task aloud as written. Do not point, and do not explain a screen.
If someone is stuck for a minute, note it and move on. Write down:

- whether they finished without help;
- where they hesitated, and what they said while they did;
- whether they tapped an "i", and whether they needed to.

## The five tasks

Digits are Latin in the Bangla, as in the app.

| # | Who | Task (read this aloud) | Done when | Watch for |
|---|---|---|---|---|
| 1 | Teacher | যাচাইয়ের তালিকায় যে পেমেন্টটি ফির সাথে মিলেছে, সেটি অনুমোদন করুন। *Approve the payment that matches the fee.* | They tap Approve on the matching row | Do they check the TrxID against an SMS first? |
| 2 | Teacher | যে পেমেন্টে টাকা কম এসেছে, সেটি খুলে বলুন কত কম। *Open the payment that came up short and say by how much.* | They say the amount | Do they look for a "Partial" button on the list, which is gone? |
| 3 | Teacher | দেরি করা সবাইকে রিমাইন্ডার পাঠান। রিমাইন্ডার কোথায় পৌঁছাবে? *Remind everyone who is late. Where does the reminder arrive?* | They send it and say "in the app" | Do they find the "i" beside Remind, or read it in the confirmation? |
| 4 | Teacher | এই ব্যাচে কারা এখনও গ্রহণ করেনি? *In this batch, who hasn't accepted yet?* | They name the pending seats | Does anyone read "Hasn't accepted yet" as "said no"? |
| 5 | Guardian | আপনার সন্তানের ফি কত বাকি? আপনার পাঠানো টাকা কি আবার পাঠাতে হবে? *How much does your child owe? Do you need to send your payment again?* | They give the amount and say "no" | **Anyone who says yes fails the trial.** "Please don't pay this again" exists to stop exactly that. |

## What counts as passing

- **Task 5 is a hard line.** If one guardian would pay twice, the
  "Please don't pay this again" line goes back to its longer form before the
  next release, whatever else passed.
- **Tasks 1–4** pass when most people finish without help. Write down each
  hesitation anyway: two people stuck in the same place is a finding, even
  when both got there in the end.
- **An "i" nobody needed** is a good sign. An "i" that three people needed
  means the sentence behind it belongs back on the screen.

## Results

Add a row per person. A failing row stays in the table with its finding, as
in `bangla-layout-check.md`.

| Date | Person (role, no name) | Language, text size | Tasks done without help | Hesitations and quotes | "i" tapped |
|---|---|---|---|---|---|
| | | | | | |
