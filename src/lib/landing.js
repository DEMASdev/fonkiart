// Where signing in takes someone: a buyer to My Account, anyone else to the Collectors Room. ONCE, as
// they sign in: with the form in this tab, or with the sign-in link in an email.
// The site is told of a sign-in far more often than that: on every reload, and each time this tab comes
// back to the front (supabase-js tells it again then). It used to land them every one of those times,
// so somebody signed in and looking at art was thrown onto My Account by coming back to the tab.

// The sign-in link in an email brings them here with this in the address bar, which supabase-js takes out.
export const isSignInLink = (hash) => /(?:^#|&)access_token=/.test(String(hash || ""));

// user: who is signed in now. was: who was, as this tab knew it: an id, "" (nobody), or undefined, the
// first it hears of it. byLink: this page was opened by a sign-in link. hidden: another tab is in front
// (that is where they signed in). stays: the page that is open only leaves by itself (a conversation, an invoice).
export function landing({ user, was, byLink, hidden, stays }) {
  if (!user || stays) return null;
  const justSignedIn = was === undefined ? byLink : was !== user.id && !hidden;
  if (!justSignedIn) return null;
  return user.user_metadata?.role === "buyer" ? "buyer-dashboard" : "collectors-room";
}
