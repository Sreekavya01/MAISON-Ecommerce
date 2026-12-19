import { doc, getDoc } from 'firebase/firestore';
import { db } from '../firebase';

export const USER_ROLES = Object.freeze({
  CUSTOMER: 'customer',
  ADMIN: 'admin',
  DELIVERY_PARTNER: 'deliveryPartner',
});

export async function getUserProfile(user) {
  if (!user?.uid) return null;

  let userSnapshot;
  try {
    userSnapshot = await getDoc(doc(db, 'users', user.uid));
  } catch (lookupError) {
    const error = new Error('Unable to read the Firebase user profile.');
    error.code =
      lookupError.code === 'permission-denied' ||
      lookupError.code === 'firestore/permission-denied'
        ? 'auth/role-lookup-permission-denied'
        : 'auth/role-lookup-failed';
    throw error;
  }

  if (!userSnapshot.exists()) return null;

  return userSnapshot.data();
}

export async function getUserRole(user) {
  const profile = await getUserProfile(user);
  const role = profile?.role;

  return typeof role === 'string' ? role : '';
}

export function getRoleDestination(role, customerDestination = '/account') {
  if (role === USER_ROLES.ADMIN) return '/admin-dashboard';
  if (role === USER_ROLES.DELIVERY_PARTNER) return '/delivery-dashboard';
  if (role === USER_ROLES.CUSTOMER) return customerDestination;

  const error = new Error('The authenticated account has an invalid role.');
  error.code = role ? 'auth/invalid-role' : 'auth/missing-profile';
  throw error;
}
