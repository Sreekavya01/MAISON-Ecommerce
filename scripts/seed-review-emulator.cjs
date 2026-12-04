/*
 * Seeds only the local Firebase Emulator Suite. The emulator host variables
 * are set before firebase-admin is loaded so this script cannot reach the
 * production project accidentally.
 */
process.env.FIRESTORE_EMULATOR_HOST = '127.0.0.1:8080';
process.env.FIREBASE_AUTH_EMULATOR_HOST = '127.0.0.1:9099';

const path = require('node:path');
const { createRequire } = require('node:module');

// Resolve firebase-admin from the Functions package boundary so Node uses the
// installed package exports from functions/node_modules, even when this script
// is launched from the repository root.
const requireFunctionsDependency = createRequire(
  path.resolve(__dirname, '../functions/package.json')
);
const { initializeApp } = requireFunctionsDependency('firebase-admin/app');
const { getAuth } = requireFunctionsDependency('firebase-admin/auth');
const { getFirestore } = requireFunctionsDependency('firebase-admin/firestore');

const projectId = 'maison-ecommerce-d75bd';
initializeApp({ projectId });

const auth = getAuth();
const db = getFirestore();

const ensureUser = async ({ email, password, displayName }) => {
  try {
    return await auth.getUserByEmail(email);
  } catch (error) {
    if (error.code !== 'auth/user-not-found') throw error;
    return auth.createUser({ email, password, displayName });
  }
};

const seed = async () => {
  const customer = await ensureUser({
    email: 'review-customer@example.test',
    password: 'ReviewTest123!',
    displayName: 'Local Review Customer',
  });
  const admin = await ensureUser({
    email: 'review-admin@example.test',
    password: 'ReviewAdmin123!',
    displayName: 'Local Review Admin',
  });

  await db.collection('users').doc(customer.uid).set({
    name: 'Local Review Customer',
    email: customer.email,
    role: 'customer',
    createdAt: new Date(),
  }, { merge: true });
  await db.collection('users').doc(admin.uid).set({
    name: 'Local Review Admin',
    email: admin.email,
    role: 'admin',
    createdAt: new Date(),
  }, { merge: true });

  const productId = 'local-review-product';
  const orderId = 'LOCAL_DELIVERED_REVIEW_ORDER';
  const product = {
    id: productId,
    name: 'Local Review Test Product',
    category: 'Footwear',
    description: 'A product used only for local review testing.',
    price: 1999,
    stock: 10,
    image: 'https://placehold.co/600x750/F5E7B2/172B4D?text=MAISON+TEST',
    colors: ['Mustard yellow'],
    quantity: 1,
  };

  await db.collection('products').doc(productId).set(product);
  await db.collection('orders').doc(orderId).set({
    userId: customer.uid,
    orderId,
    orderStatus: 'Delivered',
    total: product.price,
    customer: {
      fullName: 'Local Review Customer',
      email: customer.email,
    },
    products: [product],
  });

  console.log(JSON.stringify({
    customer: { email: 'review-customer@example.test', password: 'ReviewTest123!' },
    admin: { email: 'review-admin@example.test', password: 'ReviewAdmin123!' },
    orderId,
    productId,
  }, null, 2));
};

seed().catch((error) => {
  console.error('Local review emulator seed failed:', error);
  process.exitCode = 1;
});
