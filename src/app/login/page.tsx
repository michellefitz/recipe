import LoginForm from "@/components/LoginForm";

export const dynamic = "force-dynamic";

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string }>;
}) {
  const { next } = await searchParams;
  // Only same-site paths, so a crafted ?next= can't bounce you off the app.
  const destination = next && next.startsWith("/") && !next.startsWith("//") ? next : "/";

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col items-center justify-center px-6 py-16">
      <h1 className="masthead text-[2rem] leading-none text-ink">Recipe book</h1>
      <p className="mt-3 mb-10 text-center text-[0.9375rem] leading-relaxed text-muted">
        The things you've cooked and would cook again.
      </p>
      <LoginForm next={destination} />
    </main>
  );
}
