export default function WorkspacePlaceholder({ page }) {
  return (
    <div className="placeholder-page">
      <div className="page-heading">
        <div>
          <span className="eyebrow">Your workspace</span>
          <h1>{page}</h1>
          <p>This space is ready for the next part of your workspace.</p>
        </div>
      </div>
      <section className="placeholder-card">
        <div className="placeholder-mark" aria-hidden="true">
          <span />
          <span />
          <span />
        </div>
        <h2>Good things take shape here.</h2>
        <p>
          {page} features are coming in the next implementation steps. Your account and
          workspace navigation are already in place.
        </p>
      </section>
    </div>
  );
}
