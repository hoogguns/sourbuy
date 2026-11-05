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
  ["activationLockOff", "I'll turn off Find My (Activation Lock) and sign out of iCloud before handing it over."],
  ["wiped", "I'll back it up and erase it. Anything left on it is gone."],
  ["honest", "What I told you about its condition is accurate as far as I know."],
] as const;

