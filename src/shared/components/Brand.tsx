export function Brand() {
  return (
    <div className="brand">
      <img width="32" height="32" alt="" src="/icons/icon-128.png" />
      BlinkBreak
    </div>
  );
}
export function Loading({ error }: { error: string }) {
  return (
    <main className="loading" role="status">
      <Brand />
      {error && (
        <>
          <p>{error}</p>
          <button className="secondary" onClick={() => location.reload()}>
            Retry
          </button>
        </>
      )}
    </main>
  );
}
