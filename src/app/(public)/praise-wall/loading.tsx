export default function AnsweredPrayersLoading() {
  return (
    <main className="night -mb-16 min-h-[calc(100svh-3.5rem)] md:mb-0" aria-busy="true">
      <div className="mx-auto max-w-5xl px-5 pb-14 pt-10">
        <span className="sr-only">Loading answered prayers</span>
        <div className="night-sky" />
      </div>
    </main>
  );
}
