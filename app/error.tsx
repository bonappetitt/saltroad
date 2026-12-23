"use client";
export default function ErrorPage({ reset }: { error: Error; reset: () => void }) {
  return <div className="wrap pt-20"><h1 className="text-4xl">That didn&rsquo;t load</h1><p className="mt-3">Something went wrong on our side. Your account and membership are not affected.</p><button className="btn mt-6" onClick={reset}>Try again</button></div>;
}
