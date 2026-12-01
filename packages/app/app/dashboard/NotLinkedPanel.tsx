// Shown when a signed-in operator requests an installation that isn't yet linked
// to them. The usual cause is a fresh install added AFTER their last interactive
// login: linking only happens with a fresh GitHub provider token, and a
// cookie-restored session carries none. Rather than a bare 404 (a dead end for a
// demo), offer a one-click re-authenticate that re-runs the reconcile and returns
// them here. `returnPath` must be a same-site path; the login route guards it.
export function NotLinkedPanel({ returnPath }: { returnPath: string }) {
  const href = `/auth/login?redirect=${encodeURIComponent(returnPath)}`;
  return (
    <main className="container">
      <section className="panel">
        <h1>This installation isn’t linked to your account yet</h1>
        <p>
          If you just installed the app (or added it to this organization), your session may predate
          the install. Re-authenticate with GitHub to refresh your installations — you’ll come right
          back to this page.
        </p>
        <p>
          <a href={href}>Refresh installations — re-authenticate with GitHub →</a>
        </p>
        <p className="muted">
          Still not showing up after re-authenticating? Confirm the app is installed on the right
          account and that you’re signed in as a user with access to it.
        </p>
      </section>
    </main>
  );
}
