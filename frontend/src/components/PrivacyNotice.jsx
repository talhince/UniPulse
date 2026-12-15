import { Dialog } from './Dialog.jsx';

/**
 * Privacy notice shown during registration (D3 "Accept Privacy Notice", SRS KVKK requirement).
 * Its content describes exactly what this application stores.
 */
export function PrivacyNotice({ open, onClose, onAccept, intro, closeLabel = 'Close' }) {
  return (
    <Dialog open={open} onClose={onClose} labelledBy="privacy-title" className="w-[min(36rem,calc(100vw-2rem))]">
      <div className="max-h-[80dvh] overflow-y-auto p-6 sm:p-8">
        <h2 id="privacy-title" className="text-2xl">
          Privacy notice (KVKK)
        </h2>
        {intro && <p className="mt-4 rounded-md bg-paper-2 p-4 font-semibold">{intro}</p>}
        <div className="mt-4 space-y-4 text-[0.95rem] text-ink-2">
          <p>
            UniPulse processes your personal data in line with the Turkish Personal Data Protection Law
            (KVKK, No. 6698), only to run the campus event service.
          </p>
          <div>
            <p className="font-semibold text-ink">What we store</p>
            <ul className="mt-1 list-disc space-y-1 pl-5">
              <li>Your full name and university email address.</li>
              <li>Your password, stored only as a secure hash, never in plain text.</li>
              <li>The events you register for and the events you save to Google Calendar.</li>
              <li>Your daily Wordle results, used for your statistics and the Top 3 board.</li>
            </ul>
          </div>
          <div>
            <p className="font-semibold text-ink">Why</p>
            <p className="mt-1">
              To let you log in, keep your registrations, enforce event capacity and show organizers how many
              students are attending. The organizers of a club, and the university’s SKS office, can see the name and email
              address of students who register for its events.
            </p>
          </div>
          <div>
            <p className="font-semibold text-ink">Your rights</p>
            <p className="mt-1">
              You can ask to see, correct or delete your data at any time by contacting your university’s
              Student Affairs office (SKS).
            </p>
          </div>
        </div>
        <div className="mt-7 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <button type="button" className="btn btn-secondary" onClick={onClose}>
            {closeLabel}
          </button>
          {onAccept && (
            <button type="button" className="btn btn-primary" onClick={onAccept}>
              I accept
            </button>
          )}
        </div>
      </div>
    </Dialog>
  );
}
