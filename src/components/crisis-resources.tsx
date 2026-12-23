import { useEffect } from 'react';
import { keepQuiet } from '@/lib/invitation';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';

/** Why help is showing: they asked, or the automatic check was concerned. */
export type CrisisContext = 'asked' | 'posted' | 'shared' | 'not-posted' | 'not-shared' | 'message-not-sent';

export function CrisisResources({ context, onClose }: { context: CrisisContext | null; onClose: () => void }) {
  useEffect(() => {
    if (context) keepQuiet();
  }, [context]);

  return (
    <Dialog open={context !== null} onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent className="max-h-[92dvh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>You are not alone</DialogTitle>
        </DialogHeader>
        <p className="text-sm text-muted-foreground">
          If you might hurt yourself or you are in danger, please call 911 or your local emergency
          number now. Trained people are also ready to talk with you, day or night.
        </p>

        <div className="max-h-[35dvh] overflow-y-auto mt-4 space-y-5">
          <div>
            <h3 className="text-sm font-semibold uppercase tracking-wide text-foreground mb-2">
              Immediate Crisis Support
            </h3>
            <ul className="space-y-3">
              <li>
                <strong>988 Suicide &amp; Crisis Lifeline</strong>
                <br />
                <span className="text-sm text-muted-foreground">Call or text 24/7 (US)</span>
                <br />
                <a
                  href="tel:988"
                  className="text-sm underline"
                >
                  Call or text 988
                </a>
              </li>
              <li>
                <strong>Crisis Text Line</strong>
                <br />
                <span className="text-sm text-muted-foreground">
                  Text <strong>HOME</strong> to <strong>741741</strong> (US). In the UK, text <strong>SHOUT</strong> to <strong>85258</strong>
                </span>
                <br />
                <a
                  href="https://www.crisistextline.org"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-sm underline"
                >
                  crisistextline.org
                </a>
              </li>
              <li>
                <strong>Find A Helpline</strong>
                <br />
                <span className="text-sm text-muted-foreground">Free, confidential support in your own country</span>
                <br />
                <a
                  href="https://findahelpline.com"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-sm underline"
                >
                  findahelpline.com
                </a>
              </li>
            </ul>
          </div>

          <div>
            <h3 className="text-sm font-semibold uppercase tracking-wide text-foreground mb-2">
              Mental Health Support
            </h3>
            <ul className="space-y-3">
              <li>
                <strong>NAMI Helpline</strong>
                <br />
                <span className="text-sm text-muted-foreground">Mon–Fri 10am–10pm ET (US)</span>
                <br />
                <a
                  href="tel:18009506264"
                  className="text-sm underline"
                >
                  1-800-950-6264
                </a>
                {' · '}
                <a
                  href="https://www.nami.org/help"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-sm underline"
                >
                  nami.org/help
                </a>
              </li>
              <li>
                <strong>BetterHelp</strong>
                <br />
                <span className="text-sm text-muted-foreground">Online therapy, accessible anywhere</span>
                <br />
                <a
                  href="https://www.betterhelp.com"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-sm underline"
                >
                  betterhelp.com
                </a>
              </li>
              <li>
                <strong>Open Path Collective</strong>
                <br />
                <span className="text-sm text-muted-foreground">Affordable therapy ($30–$80/session)</span>
                <br />
                <a
                  href="https://openpathcollective.org"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-sm underline"
                >
                  openpathcollective.org
                </a>
              </li>
            </ul>
          </div>
        </div>

        <div className="mt-4 space-y-3 text-sm">
          {context === 'posted' && (
            <p>Your prayer is in the jar. Some of your words made us concerned for you, so we wanted you to see this first.</p>
          )}
          {context === 'shared' && (
            <p>Your words were shared. Some of them made us concerned for you, so we wanted you to see this first.</p>
          )}
          {context === 'not-posted' && (
            <p>
              Your prayer was not posted. An automatic check thought you might be in danger, and we want
              you to reach someone who can help right now. Your words are still here when you close this.
            </p>
          )}
          {context === 'not-shared' && (
            <p>
              Your words were not shared. An automatic check thought you might be in danger, and we want
              you to reach someone who can help right now. What you wrote is still here when you close this.
            </p>
          )}
          {context === 'message-not-sent' && (
            <p>
              Your message was not sent. An automatic check thought you might be in danger yourself, and
              we want you to reach someone who can help right now.
            </p>
          )}
          <blockquote className="border-l-2 border-amber-500 pl-3 leading-relaxed">
            Hear my cry, God. Listen to my prayer. From the end of the earth, I will call to you, when my
            heart is overwhelmed. Lead me to the rock that is higher than I.
            <footer className="mt-1 text-muted-foreground">Psalm 61:1-2, a prayer you can pray now</footer>
          </blockquote>
        </div>
        <Button onClick={onClose} className="mt-2 w-full">Close</Button>
      </DialogContent>
    </Dialog>
  );
}
