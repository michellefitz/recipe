import AddRecipeFlow from "@/components/AddRecipeFlow";

export const dynamic = "force-dynamic";

export default function AddPage() {
  return (
    <main className="mx-auto min-h-dvh w-full max-w-2xl px-5 pb-16 pt-[max(2rem,env(safe-area-inset-top))]">
      <h1 className="masthead text-[1.75rem] leading-none text-ink">Save a recipe</h1>
      <p className="eyebrow mt-3 mb-7">A new one for the book</p>
      <AddRecipeFlow />
    </main>
  );
}
