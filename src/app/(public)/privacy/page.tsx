import type { Metadata } from "next";

export const metadata: Metadata = { title: "Privacy Policy | The Prayer Jar" };

export default function PrivacyPage() {
  return (
    <main className="max-w-2xl mx-auto px-4 py-16">
      <h1 className="text-3xl font-bold tracking-tight mb-2">Privacy Policy</h1>
      <p className="text-sm text-muted-foreground mb-10">Last updated: December 23, 2026</p>

      <div className="space-y-8 text-sm leading-relaxed text-muted-foreground">
        <section>
          <h2 className="text-base font-semibold text-foreground mb-2">What we collect</h2>
          <p>
            When you sign in, we collect your email address to create your account and send
            sign-in links. We do not collect passwords. If you add a name when
            you share a prayer, anyone who visits can see it beside the prayer, and on your story if you
            mark the prayer as answered. It can be a nickname. Leave it empty and no name is shown. We
            never show your email.
          </p>
        </section>

        <section>
          <h2 className="text-base font-semibold text-foreground mb-2">How we use your data</h2>
          <p>
            Your email is used to send sign-in links and emails about prayer. New accounts get emails
            about prayer until they are turned off in Settings or from the link in any of them. We do not sell your data. We do not share your data with
            third parties except as required to operate the service (email delivery via Resend).
          </p>
        </section>

        <section>
          <h2 className="text-base font-semibold text-foreground mb-2">Cookies and sessions</h2>
          <p>
            We use a session cookie to keep you signed in. No advertising or tracking cookies
            are used.
          </p>
        </section>

        <section>
          <h2 className="text-base font-semibold text-foreground mb-2">Data retention</h2>
          <p>
            A prayer request stays on the prayer wall until you mark it answered or delete it.
            Answered prayers move to the Answered Prayers page, where anyone can read them. Some older requests were posted under our
            old 30-day rule and were hidden from the wall when their 30 days ended. They are
            still saved in your account. If you would like one back on the wall, email us.
          </p>
          <p className="mt-3">
            You can delete any of your prayer requests at any time. Deleting a request removes
            it from our database for good, along with the prayers and messages attached to it,
            and deletes the photo, audio or video attached to it from our file storage.
            Moderators may hide or remove a request that breaks our guidelines.
          </p>
          <p className="mt-3">
            If you share how you are now, anyone who can read the prayer can read that too. You can
            remove it any time, and it is deleted with the prayer.
          </p>
          <p className="mt-3">
            Each prayer request also has its own share page. Anyone with the link can open it.
            We ask search engines not to list these pages, but we can&apos;t control what they do. If
            you gave a name, it is shown there too.
          </p>
          <p className="mt-3">
            If you post without an account, we give you a private link. Anyone who has it can read
            the messages written for you and delete your prayer, so keep it to yourself. We
            can&apos;t send it again if you lose it.
          </p>
          <p className="mt-3">
            We keep your account information until you delete your account. You can do that
            yourself at any time from Settings. It permanently removes your account, your prayer
            requests (with the photos, audio or video attached to them), and the prayers and messages you
            left on other people&apos;s requests. Reports you made are kept for our moderators
            but no longer show who made them. A group you started that still has other members
            is handed to one of them.
          </p>
        </section>

        <section>
          <h2 className="text-base font-semibold text-foreground mb-2">Contact</h2>
          <p>
            For privacy questions or data deletion requests, email us at{" "}
            <a href="mailto:hello@prayerjar.org" className="text-primary underline underline-offset-4">
              hello@prayerjar.org
            </a>.
          </p>
        </section>
      </div>
    </main>
  );
}
