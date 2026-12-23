// Flags ingredients that contradict a recipe's dietary labels. A safety net for obvious slips,
// used on the seed data and in the admin form. It cannot prove a recipe is safe for an allergy.
const DAIRY = "butter|ghee|milk|buttermilk|cream|crema|cheese|cheddar|feta|mozzarella|mascarpone|parmesan|pecorino|gruyère|yoghurt|yogurt|jack";
const MEAT = "chicken|beef|pork|lamb|bacon|ham|chorizo|sausage|guanciale|pancetta|lardons|sirloin|(?:skirt|rump|beef) steak|turkey|duck";
const SEAFOOD = "fish|salmon|tuna|cod|mackerel|shrimp|prawns?|crayfish|bonito|dashi|anchov(?:y|ies)|oyster sauce";
const GLUTEN = "flour|bread|breads|baguettes?|brioche|pasta|spaghetti|macaroni|bulgur|couscous|filo|savoiardi|soy sauce|ramen|gyoza wrappers|oats|barley|seitan";

const RULES: Record<string, string> = {
  vegan: [DAIRY, MEAT, SEAFOOD, "eggs?", "egg (?:yolks|whites)", "honey", "mayonnaise", "gelatine"].join("|"),
  vegetarian: [MEAT, SEAFOOD, "gelatine"].join("|"),
  pescatarian: MEAT,
  "dairy-free": DAIRY,
  "gluten-free": GLUTEN,
};
// Things that merely sound like the above.
const SAFE = /coconut (milk|cream)|coconut water|peanut butter|almond butter|yam flour|cornflour|corn ?flour|rice flour|gluten-free [a-z ]+|vegetable stock|butter beans?/gi;

export function dietConflicts(tags: string[], items: string[]): string[] {
  return tags.flatMap((tag) => {
    const rule = RULES[tag];
    if (!rule) return [];
    const re = new RegExp(`(?<![\\p{L}])(?:${rule})(?![\\p{L}])`, "iu");
    return items.flatMap((item) => {
      const hit = item.replace(SAFE, "").match(re);
      return hit ? [`“${item}” does not look ${tag} (${hit[0]})`] : [];
    });
  });
}
