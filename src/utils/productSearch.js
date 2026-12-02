const SEARCH_SYNONYMS = Object.freeze({
  dress: ['dress', 'dresses', 'gown', 'gowns', 'frock', 'maxi', 'midi', 'mini'],
  shoe: [
    'shoe',
    'shoes',
    'footwear',
    'sneaker',
    'sneakers',
    'trainer',
    'trainers',
    'sports shoe',
    'running shoe',
    'boots',
    'sandals',
    'heels',
    'flats',
    'loafers',
    'slippers',
  ],
  bag: [
    'bag',
    'bags',
    'handbag',
    'handbags',
    'backpack',
    'backpacks',
    'sling bag',
    'sling bags',
    'purse',
    'purses',
    'tote',
    'totes',
    'clutch',
    'clutches',
  ],
  jean: ['jean', 'jeans', 'denim', 'denims'],
});

const SEARCH_INTENT_WORDS = new Set([
  'a',
  'an',
  'for',
  'find',
  'me',
  'of',
  'outfit',
  'outfits',
  'please',
  'product',
  'products',
  'recommend',
  'recommendation',
  'recommendations',
  'show',
  'some',
  'suggest',
  'the',
]);

const normalizeSearchText = (value) =>
  String(value || '')
    .toLowerCase()
    .replace(/[’']/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

const getSearchTokens = (value) =>
  normalizeSearchText(value)
    .split(/\s+/)
    .filter((token) => token && !SEARCH_INTENT_WORDS.has(token));

const getSynonymAlternatives = (token) => {
  const alternatives = new Set([token]);

  Object.entries(SEARCH_SYNONYMS).forEach(([key, synonyms]) => {
    if (key === token || synonyms.includes(token)) {
      synonyms.forEach((synonym) => alternatives.add(normalizeSearchText(synonym)));
    }
  });

  return [...alternatives];
};

const getProductSearchFields = (product = {}) => [
  product.name,
  product.category,
  product.brand,
  product.description,
  product.subcategory,
  product.type,
  product.gender,
  ...(Array.isArray(product.keywords) ? product.keywords : []),
  ...(Array.isArray(product.tags) ? product.tags : []),
  ...(Array.isArray(product.colors) ? product.colors : []),
  ...(Array.isArray(product.sizes) ? product.sizes : []),
].map(normalizeSearchText).filter(Boolean);

const fieldContainsAlternative = (fields, alternative) =>
  fields.some((field) => field.includes(alternative));

export const getProductSearchScore = (product, searchTerm) => {
  const normalizedQuery = normalizeSearchText(searchTerm);
  const queryTokens = getSearchTokens(searchTerm);

  if (!normalizedQuery || queryTokens.length === 0) return 0;

  const fields = getProductSearchFields(product);
  const name = normalizeSearchText(product.name);
  let score = 0;

  if (name === normalizedQuery) score += 1000;
  else if (name.includes(normalizedQuery)) score += 500;

  for (const token of queryTokens) {
    const alternatives = getSynonymAlternatives(token);
    const matchingAlternatives = alternatives.filter((alternative) =>
      fieldContainsAlternative(fields, alternative)
    );

    if (matchingAlternatives.length === 0) return 0;

    const nameMatch = matchingAlternatives.some((alternative) =>
      name.includes(alternative)
    );
    const categoryMatch = matchingAlternatives.some((alternative) =>
      normalizeSearchText(product.category).includes(alternative)
    );
    const brandMatch = matchingAlternatives.some((alternative) =>
      normalizeSearchText(product.brand).includes(alternative)
    );

    score += nameMatch ? 120 : categoryMatch ? 75 : brandMatch ? 60 : 35;
  }

  return score;
};

export const rankProductsBySearch = (products = [], searchTerm = '') =>
  products
    .map((product) => ({
      product,
      score: getProductSearchScore(product, searchTerm),
    }))
    .filter(({ score }) => score > 0)
    .sort(
      (first, second) =>
        second.score - first.score ||
        String(first.product.name || '').localeCompare(
          String(second.product.name || '')
        )
    )
    .map(({ product }) => product);

export { SEARCH_SYNONYMS };
