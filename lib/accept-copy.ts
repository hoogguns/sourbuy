/** Shared by the accept form (client) and its validation (server). No dependencies, so the form stays light. */

/** Where the money goes. Handles only (an email, phone or @username) — never bank or card numbers. */
export const PAYOUT_METHODS = [
  ["PAYPAL", "PayPal", "PayPal email"],
  ["VENMO", "Venmo", "Venmo @username"],
  ["ZELLE", "Zelle", "Zelle email or phone"],
] as const;

/** Every box must be ticked: these are the ownership, lost/stolen, financing and Activation Lock checks. */
export const ATTESTATIONS = [
  ["owner", "It's my phone, and I have the right to sell it."],
  ["notLostStolen", "It hasn't been reported lost or stolen, and no carrier has blocked it."],
  ["paidOff", "It's fully paid off — no carrier installment plan or lease still running."],
  ["activationLockOff", "I'll switch off its anti-theft lock before handing it over: Find My and iCloud on an iPhone, my Google and Samsung accounts on a Galaxy."],
  ["wiped", "I'll back it up and erase it. Anything left on it is gone."],
  ["honest", "What I told you about its condition is accurate as far as I know."],
] as const;

/** "Get it ready" steps for the phone being sold, in the words its maker uses. */
export function prepSteps(model: string | null | undefined): string {
  return /galaxy/i.test(model ?? "")
    ? "back it up, remove your Google and Samsung accounts (that switches off Find My Mobile and Factory Reset Protection), then erase it (Settings → General management → Reset → Factory data reset)"
    : "back it up, turn off Find My, sign out of iCloud, then erase it (Settings → General → Transfer or Reset iPhone)";
}
