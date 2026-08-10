"use client";

import { useState } from "react";
import type { IngredientGroup, MethodGroup } from "@/lib/types";

/**
 * Ingredients and method, tappable so you can keep your place while cooking.
 * The ticks are deliberately not saved anywhere: they're about where you are
 * in this pan of food, not a fact about the recipe, and finding yesterday's
 * ticks still on it would be worse than starting clean.
 */
export default function RecipeBody({
  ingredients,
  method,
}: {
  ingredients: IngredientGroup[];
  method: MethodGroup[];
}) {
  const [done, setDone] = useState<Set<string>>(new Set());

  function toggle(key: string) {
    setDone((current) => {
      const next = new Set(current);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }

  // Steps are numbered across the whole recipe, not restarted per section —
  // "step 9" should mean one thing when you're reading it back.
  let stepNumber = 0;

  return (
    <>
      {ingredients.length > 0 && (
        <section className="mt-10">
          <h2 className="eyebrow">Ingredients</h2>
          {ingredients.map((group, groupIndex) => (
            <div key={`${group.heading ?? "main"}-${groupIndex}`} className="mt-4">
              {group.heading && (
                <h3 className="display mt-6 mb-2 text-[0.9375rem] text-ink-soft">
                  {group.heading}
                </h3>
              )}
              <ul>
                {group.items.map((item, itemIndex) => {
                  const key = `i-${groupIndex}-${itemIndex}`;
                  const ticked = done.has(key);
                  return (
                    <li key={key} className="border-b border-rule/70 last:border-0">
                      <button
                        type="button"
                        onClick={() => toggle(key)}
                        aria-pressed={ticked}
                        className={`tickable py-3 text-[1rem] leading-snug ${
                          ticked ? "ticked" : "text-ink"
                        }`}
                      >
                        {item}
                      </button>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </section>
      )}

      {method.length > 0 && (
        <section className="mt-12">
          <h2 className="eyebrow">Method</h2>
          {method.map((group, groupIndex) => (
            <div key={`${group.heading ?? "main"}-${groupIndex}`}>
              {group.heading && (
                <h3 className="display mt-7 mb-1 text-[0.9375rem] text-ink-soft">
                  {group.heading}
                </h3>
              )}
              <ol className="mt-2">
                {group.steps.map((step, stepIndex) => {
                  const key = `m-${groupIndex}-${stepIndex}`;
                  const ticked = done.has(key);
                  stepNumber += 1;
                  const number = stepNumber;
                  return (
                    <li key={key} className="border-b border-rule/70 last:border-0">
                      <button
                        type="button"
                        onClick={() => toggle(key)}
                        aria-pressed={ticked}
                        className="tickable flex gap-4 py-4"
                      >
                        <span
                          className={`eyebrow shrink-0 pt-1 ${ticked ? "opacity-40" : ""}`}
                          style={{ fontVariantNumeric: "tabular-nums" }}
                        >
                          {String(number).padStart(2, "0")}
                        </span>
                        <span
                          className={`text-[1rem] leading-relaxed ${
                            ticked ? "ticked" : "text-ink"
                          }`}
                        >
                          {step}
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ol>
            </div>
          ))}
        </section>
      )}
    </>
  );
}
