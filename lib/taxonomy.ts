// The one list of tags. The filters, admin form, search parser and seed validation all read it.
export const MEALS = {
  breakfast: "Breakfast", brunch: "Brunch", lunch: "Lunch", dinner: "Dinner",
  snack: "Snacks", dessert: "Desserts", drink: "Drinks", smoothie: "Smoothies",
} as const;

export const DIETS = {
  vegan: "Vegan", vegetarian: "Vegetarian", pescatarian: "Pescatarian", "dairy-free": "Dairy-free",
  "gluten-free": "Gluten-free", "high-protein": "High-protein", "lower-fat": "Lower-fat",
} as const;

export const THEMES = {
  quick: "Quick meals", budget: "Budget meals", family: "Family meals", "busy-worker": "Busy workdays",
  "meal-prep": "Meal prep", comfort: "Comfort food", beginner: "Beginner-friendly",
  athlete: "Athlete-friendly", recovery: "Recovery meals", balanced: "Balanced everyday",
} as const;

export const CUISINES = [
  "African", "American", "Argentine", "Australian", "Caribbean", "Chinese", "French", "Indian",
  "International", "Italian", "Japanese", "Korean", "Malaysian", "Mediterranean", "Mexican",
  "Middle Eastern", "Polish", "Thai", "Vietnamese",
] as const;

export const TIMES = [15, 30, 45, 60] as const;

export const label = (key: string): string =>
  ({ ...MEALS, ...DIETS, ...THEMES } as Record<string, string>)[key] ?? key;
