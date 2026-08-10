import Link from "next/link";
import { notFound } from "next/navigation";
import RecipeForm from "@/components/RecipeForm";
import { getRecipe } from "@/lib/recipes";

export const dynamic = "force-dynamic";

export default async function EditRecipePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const recipe = await getRecipe(id);
  if (!recipe) notFound();

  return (
    <main className="mx-auto min-h-dvh w-full max-w-2xl px-5 pb-16 pt-[max(2rem,env(safe-area-inset-top))]">
      <Link href={`/recipe/${recipe.id}`} className="link-quiet">
        Back to the recipe
      </Link>
      <h1 className="masthead mt-6 text-[1.75rem] leading-tight text-ink">{recipe.title}</h1>
      <p className="eyebrow mt-3 mb-7">Editing</p>
      <RecipeForm mode="edit" recipe={recipe} />
    </main>
  );
}
