const SEARCH_SYNONYMS = Object.freeze({
  dress: ['dress', 'dresses', 'gown', 'gowns', 'frock', 'maxi', 'midi', 'mini'],
  shoe: ['shoe', 'shoes', 'footwear', 'sneaker', 'sneakers', 'trainer', 'trainers', 'boots', 'sandals', 'heels', 'flats', 'loafers', 'slippers'],
  bag: ['bag', 'bags', 'handbag', 'handbags', 'backpack', 'backpacks', 'sling bag', 'sling bags', 'purse', 'purses', 'tote', 'totes', 'clutch', 'clutches'],
  jean: ['jean', 'jeans', 'denim', 'denims'],
  shirt: ['shirt', 'shirts', 'top', 'tops', 'tee', 'tees', 'blouse', 'blouses'],
  handbag: ['handbag', 'handbags', 'purse', 'purses'],
});

const COLOUR_FAMILIES = Object.freeze({
  yellow: ['yellow', 'mustard', 'golden', 'gold', 'lemon', 'amber', 'ochre', 'saffron', 'marigold', 'honey'],
  blue: ['blue', 'navy', 'sky', 'royal', 'cobalt', 'powder', 'denim', 'teal', 'turquoise', 'aqua'],
  red: ['red', 'maroon', 'burgundy', 'wine', 'crimson', 'scarlet', 'brick', 'rust'],
  green: ['green', 'olive', 'mint', 'emerald', 'lime', 'sage', 'forest', 'khaki'],
  pink: ['pink', 'blush', 'rose', 'baby', 'hot', 'fuchsia', 'magenta', 'peach'],
  brown: ['brown', 'tan', 'camel', 'chocolate', 'coffee', 'mocha', 'beige', 'taupe', 'caramel'],
  purple: ['purple', 'lavender', 'lilac', 'violet', 'plum', 'mauve', 'orchid'],
  grey: ['grey', 'gray', 'charcoal', 'silver', 'ash', 'slate', 'smoke'],
  orange: ['orange', 'coral', 'terracotta', 'tangerine', 'rust'],
  black: ['black', 'onyx', 'jet'],
  white: ['white', 'ivory', 'cream', 'offwhite', 'off white', 'pearl'],
});

const SEARCH_INTENT_WORDS = new Set(['a', 'an', 'for', 'find', 'me', 'of', 'outfit', 'outfits', 'please', 'product', 'products', 'recommend', 'recommendation', 'recommendations', 'show', 'some', 'suggest', 'the', 'colour', 'color', 'light', 'dark', 'bright', 'pale', 'deep', 'under', 'below', 'within', 'upto', 'up', 'to', 'less', 'than', 'not', 'more', 'budget', 'spend', 'price', 'priced', 'rupee', 'rupees', 'rs', 'inr', 'maximum', 'max', 'around', 'wear', 'build', 'create', 'look', 'style', 'styling', 'give', 'want', 'help']);
const RECOMMENDATION_INTENT_WORDS = new Set(['casual', 'college', 'formal', 'office', 'party', 'winter', 'summer', 'wedding', 'work', 'occasion', 'seasonal', 'layering']);
const normalizeSearchText = (value) => String(value || '').toLowerCase().replace(/[â€™']/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
const getSearchTokens = (value) => normalizeSearchText(value)
  .split(/\s+/)
  .filter((token) => token && !/^\d+(?:\.\d+)?$/.test(token) && !SEARCH_INTENT_WORDS.has(token));

const BUDGET_PATTERNS = [
  /(?:under|below|within|upto|up to|less than|max(?:imum)?|not more than)\s*(?:₹|rs\.?|inr)?\s*([\d,]+)/i,
  /(?:budget|spend|price)\s*(?:of|is|around|under|up to|:)?\s*(?:₹|rs\.?|inr)?\s*([\d,]+)/i,
];

export const getBudgetLimit = (value) => {
  const match = BUDGET_PATTERNS
    .map((pattern) => String(value || '').match(pattern))
    .find(Boolean);

  if (!match) return null;

  const amount = Number(match[1].replace(/,/g, ''));
  return Number.isFinite(amount) && amount > 0 ? amount : null;
};
const getSynonymAlternatives = (token) => {
  const alternatives = new Set([token]);
  Object.entries(SEARCH_SYNONYMS).forEach(([key, synonyms]) => {
    if (key === token || synonyms.includes(token)) synonyms.forEach((synonym) => alternatives.add(normalizeSearchText(synonym)));
  });
  return [...alternatives];
};

const getAttributeValues = (product, names) => names.flatMap((name) => {
  const value = product?.[name];
  if (Array.isArray(value)) return value;
  if (value && typeof value === 'object') return Object.keys(value).concat(Object.values(value));
  return value == null ? [] : [value];
});

const getProductSearchFields = (product = {}) => [
  product.name, product.category, product.brand, product.description, product.subcategory, product.type, product.gender,
  ...(Array.isArray(product.keywords) ? product.keywords : []),
  ...(Array.isArray(product.tags) ? product.tags : []),
  ...(Array.isArray(product.colors) ? product.colors : []),
  ...(Array.isArray(product.sizes) ? product.sizes : []),
  ...(Array.isArray(product.variants) ? product.variants.flatMap((variant) => typeof variant === 'object' ? Object.values(variant) : variant) : []),
  ...getAttributeValues(product, ['color', 'colour', 'colorNames', 'colourNames', 'availableColors', 'availableColours', 'colorVariants', 'colourVariants', 'variantColors', 'variantColours', 'colorImages']),
].map(normalizeSearchText).filter(Boolean);

const getColourFamily = (value) => {
  const text = normalizeSearchText(value);
  return Object.entries(COLOUR_FAMILIES).find(([, shades]) => shades.some((shade) => text.includes(shade)))?.[0] || null;
};
const getRequestedColourFamilies = (query) => getSearchTokens(query).map(getColourFamily).filter(Boolean).filter((family, index, all) => all.indexOf(family) === index);
const getProductColours = (product) => [
  ...(Array.isArray(product?.colors) ? product.colors : []),
  ...getAttributeValues(product, ['color', 'colour', 'colorNames', 'colourNames', 'availableColors', 'availableColours', 'colorVariants', 'colourVariants', 'variantColors', 'variantColours', 'colorImages']),
  ...(Array.isArray(product?.variants) ? product.variants.flatMap((variant) => typeof variant === 'object' ? [variant.color, variant.colour, variant.name] : variant) : []),
  ...getAttributeValues(product, ['availableVariants']),
].filter(Boolean).map(String);

export const getProductSearchScore = (product, searchTerm) => {
  const normalizedQuery = normalizeSearchText(searchTerm);
  const queryTokens = getSearchTokens(searchTerm);
  if (!normalizedQuery || queryTokens.length === 0) return 0;
  const fields = getProductSearchFields(product);
  const name = normalizeSearchText(product.name);
  const productText = fields.join(' ');
  const requestedFamilies = getRequestedColourFamilies(searchTerm);
  const productColours = getProductColours(product);
  const productFamilies = productColours.map(getColourFamily).filter(Boolean);
  let score = name === normalizedQuery ? 1000 : name.includes(normalizedQuery) ? 500 : 0;

  for (const token of queryTokens) {
    const family = getColourFamily(token);
    if (family && requestedFamilies.length > 0) {
      const exact = productColours.some((colour) => normalizeSearchText(colour).includes(token)) || productText.includes(token);
      if (exact) score += 240;
      else if (productFamilies.includes(family)) score += 150;
      else if (family === 'yellow' && productFamilies.includes('brown')) score += 55;
      else if (family === 'brown' && productFamilies.includes('yellow')) score += 55;
      else return 0;
      continue;
    }
    const matching = getSynonymAlternatives(token).filter((alternative) => productText.includes(alternative));
    if (matching.length === 0) return 0;
    score += matching.some((alternative) => name.includes(alternative)) ? 120 : matching.some((alternative) => normalizeSearchText(product.category).includes(alternative)) ? 75 : 35;
  }
  return score;
};

export const rankProductsBySearch = (products = [], searchTerm = '') => products
  .map((product) => ({ product, score: getProductSearchScore(product, searchTerm) }))
  .filter(({ product, score }) => {
    const budgetLimit = getBudgetLimit(searchTerm);
    return score > 0 &&
      (!budgetLimit || Number(product.price) <= budgetLimit);
  })
  .sort((first, second) => second.score - first.score || String(first.product.name || '').localeCompare(String(second.product.name || '')))
  .map(({ product }) => product);

export const selectProductsForBudget = (
  products = [],
  searchTerm = '',
  maximumProducts = 4
) => {
  const rankedProducts = rankProductsBySearch(products, searchTerm);
  const budgetLimit = getBudgetLimit(searchTerm);

  if (!budgetLimit) return rankedProducts.slice(0, maximumProducts);

  let remainingBudget = budgetLimit;

  return rankedProducts.filter((product) => {
    const price = Number(product.price);

    if (!Number.isFinite(price) || price < 0 || price > remainingBudget) {
      return false;
    }

    remainingBudget -= price;
    return true;
  }).slice(0, maximumProducts);
};

export const hasProductSearchIntent = (searchTerm = '') =>
  getSearchTokens(searchTerm).some(
    (token) =>
      RECOMMENDATION_INTENT_WORDS.has(token) ||
      getColourFamily(token) ||
      getSynonymAlternatives(token).length > 1
  );

export { COLOUR_FAMILIES, SEARCH_SYNONYMS };
