import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';

import {
  LockKeyhole,
  Mail,
  UserRound,
  ArrowRight,
  Eye,
  EyeOff,
} from 'lucide-react';

import {
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  sendPasswordResetEmail,
  signOut,
  GoogleAuthProvider,
  signInWithPopup,
  onAuthStateChanged,
} from 'firebase/auth';

import {
  doc,
  getDoc,
  serverTimestamp,
  setDoc,
  writeBatch,
} from 'firebase/firestore';

import { auth, db, setAuthPersistence } from '../firebase';
import {
  getRoleDestination,
  getUserProfile,
  getUserRole,
} from '../utils/userRoles';

import {
  ADMIN_NOTIFICATION_TYPES,
  addAdminNotificationWrite,
  adminNotificationIds,
} from '../utils/adminNotifications';

import toast from 'react-hot-toast';
import SEO from '../components/SEO';

import './Login.css';

function Login() {
  const navigate = useNavigate();
  const location = useLocation();

  const requestedCustomerDestination = location.state?.from;

  const customerDestination =
    typeof requestedCustomerDestination === 'string' &&
    requestedCustomerDestination.startsWith('/account')
      ? requestedCustomerDestination
      : '/account';

  const [mode, setMode] = useState('login');
  const [loading, setLoading] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(false);
  const redirectInProgress = useRef(false);

  const [formData, setFormData] = useState({
    name: '',
    email: '',
    password: '',
  });

  const handleChange = (event) => {
    setFormData({
      ...formData,
      [event.target.name]: event.target.value,
    });
  };

  // CREATE OR REPAIR CUSTOMER PROFILE
  const ensureUserProfile = useCallback(async (user, registrationName = '') => {
    const userRef = doc(db, 'users', user.uid);
    const userSnapshot = await getDoc(userRef);

    const existingData = userSnapshot.exists()
      ? userSnapshot.data()
      : {};

    const role = await getUserRole(user);

    // Never change an existing admin account.
    if (role === 'admin') {
      return {
        ...existingData,
        role,
      };
    }

    // Do not automatically change another existing role.
    if (
      existingData.role &&
      existingData.role !== 'customer'
    ) {
      return existingData;
    }

    const customerName =
      existingData.name ||
      user.displayName ||
      registrationName.trim() ||
      user.email?.split('@')[0] ||
      'MAISON Customer';

    // A customer can only update the fields granted by firestore.rules.
    // In particular, email, role and createdAt are not customer-writable.
    // Existing local/legacy profiles therefore must not be "repaired" by
    // attempting to write those protected fields during login.
    if (userSnapshot.exists() && existingData.name) {
      return existingData;
    }

    const userData = userSnapshot.exists()
      ? { name: customerName }
      : {
          name: customerName,
          email: user.email || '',
          role: 'customer',
          createdAt: serverTimestamp(),
        };

    // STEP 1: SAVE CUSTOMER PROFILE FIRST
    await setDoc(userRef, userData, { merge: true });

    // STEP 2: CREATE ADMIN NOTIFICATION SEPARATELY
    // A notification failure will not affect the customer profile.
    if (
      !userSnapshot.exists() ||
      !existingData.role
    ) {
      try {
        const notificationBatch = writeBatch(db);

        addAdminNotificationWrite(notificationBatch, {
          id: adminNotificationIds.customer(user.uid),
          type: ADMIN_NOTIFICATION_TYPES.CUSTOMER_REGISTERED,
          message: `${customerName} created a MAISON customer account.`,
          relatedDocumentId: user.uid,
          sourceCollection: 'users',
          targetPage: '/admin-customers',
        });

        await notificationBatch.commit();

      } catch (notificationError) {
        console.error(
          'Customer notification could not be created:',
          notificationError
        );
      }
    }

    return {
      ...existingData,
      ...userData,
    };
  }, []);

  // REDIRECT USER BASED ON FIRESTORE ROLE
  const redirectUser = useCallback(async (user, { createProfile = false, message = true } = {}) => {
    if (redirectInProgress.current) return;
    redirectInProgress.current = true;

    try {
      if (createProfile) await ensureUserProfile(user);

      const profile = await getUserProfile(user);
      const role = profile?.role || '';

      if (
        role === 'deliveryPartner' &&
        ['pending', 'rejected', 'deactivated'].includes(profile.approvalStatus)
      ) {
        const error = new Error('Delivery partner approval is required.');
        error.code = profile.approvalStatus === 'rejected'
          ? 'auth/delivery-partner-rejected'
          : profile.approvalStatus === 'deactivated'
            ? 'auth/delivery-partner-deactivated'
            : 'auth/delivery-partner-pending';
        throw error;
      }

      const destination = getRoleDestination(role, customerDestination);

      if (message) {
        toast.success(
          role === 'admin'
            ? 'Welcome to MAISON Admin Dashboard!'
            : role === 'deliveryPartner'
              ? 'Welcome to the MAISON Delivery Dashboard!'
              : 'Welcome to MAISON!'
        );
      }

      navigate(destination, { replace: true });
    } catch (error) {
      redirectInProgress.current = false;
      await signOut(auth);
      throw error;
    }
  }, [customerDestination, ensureUserProfile, navigate]);

  useEffect(() => {
    let active = true;
    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      if (!active || !user || loading || redirectInProgress.current) return;

      try {
        await redirectUser(user, { message: false });
      } catch (error) {
        if (active && error.code !== 'auth/missing-profile') {
          console.error('Restored session role verification error:', error);
        }
      }
    });

    return () => {
      active = false;
      unsubscribe();
    };
  }, [loading, redirectUser]);

  // GOOGLE SIGN-IN
  const handleGoogleSignIn = async () => {
    if (loading) return;

    setLoading(true);

    try {
      await setAuthPersistence(rememberMe);

      const provider = new GoogleAuthProvider();

      provider.setCustomParameters({
        prompt: 'select_account',
      });

      const result = await signInWithPopup(auth, provider);

      await redirectUser(result.user, { createProfile: true });

    } catch (error) {
      console.error('Google authentication error:', error);

      const errorMessages = {
        'auth/popup-closed-by-user':
          'Google sign-in was cancelled.',
        'auth/popup-blocked':
          'Your browser blocked the Google sign-in popup.',
        'auth/cancelled-popup-request':
          'Google sign-in was cancelled.',
        'auth/account-exists-with-different-credential':
          'An account already exists with this email. Please use your original login method.',
        'auth/network-request-failed':
          'Network error. Please check your internet connection.',
        'auth/persistence-unavailable':
          'Unable to save your sign-in session in this browser.',
        'auth/role-lookup-permission-denied':
          'Unable to verify your account role. Please try again.',
        'auth/role-lookup-failed':
          'Unable to verify your account role. Please try again.',
        'auth/missing-profile':
          'Your account profile could not be found. Please contact MAISON support.',
        'auth/invalid-role':
          'Your account is not authorized for MAISON. Please contact support.',
        'auth/delivery-partner-pending':
          'Your registration is awaiting admin approval.',
        'auth/delivery-partner-rejected':
          'Your registration has been rejected. Please contact the administrator.',
        'auth/delivery-partner-deactivated':
          'Your delivery partner access has been deactivated. Please contact the administrator.',
        'permission-denied':
          'Unable to save your customer profile. Please check Firebase permissions.',
      };

      toast.error(
        errorMessages[error.code] ||
        'Google sign-in failed. Please try again.'
      );

    } finally {
      setLoading(false);
    }
  };

  // EMAIL AND PASSWORD LOGIN / REGISTRATION
  const handleSubmit = async (event) => {
    event.preventDefault();

    if (loading) return;

    setLoading(true);

    try {
      const email = formData.email.trim().toLowerCase();
      const password = formData.password;

      // FORGOT PASSWORD
      if (mode === 'forgot') {
        await sendPasswordResetEmail(auth, email);

        toast.success('Password reset email sent!');
        setMode('login');
        return;
      }

      // CUSTOMER REGISTRATION
      if (mode === 'register') {
        await setAuthPersistence(rememberMe);

        const userCredential =
          await createUserWithEmailAndPassword(
            auth,
            email,
            password
          );

        const user = userCredential.user;

        await ensureUserProfile(user, formData.name);

        toast.success('Account created successfully!');

        await redirectUser(user);
        return;
      }

      // COMMON LOGIN
      await setAuthPersistence(rememberMe);

      const userCredential =
        await signInWithEmailAndPassword(
          auth,
          email,
          password
        );

      await redirectUser(userCredential.user);

    } catch (error) {
      console.error('Authentication error:', error);

      const errorMessages = {
        'auth/invalid-credential':
          'Incorrect email or password.',
        'auth/user-not-found':
          'No account found with this email.',
        'auth/wrong-password':
          'Incorrect password.',
        'auth/email-already-in-use':
          'An account with this email already exists.',
        'auth/weak-password':
          'Password must contain at least 6 characters.',
        'auth/invalid-email':
          'Please enter a valid email address.',
        'auth/too-many-requests':
          'Too many attempts. Please try again later.',
        'auth/persistence-unavailable':
          'Unable to save your sign-in session in this browser.',
        'auth/role-lookup-permission-denied':
          'Unable to verify your account role. Please try again.',
        'auth/role-lookup-failed':
          'Unable to verify your account role. Please try again.',
        'auth/missing-profile':
          'Your account profile could not be found. Please contact MAISON support.',
        'auth/invalid-role':
          'Your account is not authorized for MAISON. Please contact support.',
        'auth/delivery-partner-pending':
          'Your registration is awaiting admin approval.',
        'auth/delivery-partner-rejected':
          'Your registration has been rejected. Please contact the administrator.',
        'auth/delivery-partner-deactivated':
          'Your delivery partner access has been deactivated. Please contact the administrator.',
        'permission-denied':
          'Unable to save your customer profile. Please check Firebase permissions.',
      };

      toast.error(
        errorMessages[error.code] ||
        'Something went wrong. Please try again.'
      );

    } finally {
      setLoading(false);
    }
  };

  return (
    <main className="login-page">

      <SEO
        title="Login | MAISON"
        description="Sign in or create your MAISON account."
        robots="noindex, nofollow"
      />

      <section className="login-form-panel">

        <div className="login-form-container">

          <Link to="/" className="login-brand">
            MAISON
          </Link>

          <div className="login-heading">

            <h2>
              {mode === 'login' && 'Welcome Back'}
              {mode === 'register' && 'Create Account'}
              {mode === 'forgot' && 'Forgot Password?'}
            </h2>

            <p>
              {mode === 'login' &&
                'Sign in to your MAISON account.'}

              {mode === 'register' &&
                'Create your MAISON account to get started.'}

              {mode === 'forgot' &&
                'Enter your email address to reset your password.'}
            </p>

          </div>

          <form className="login-form" onSubmit={handleSubmit}>

            {mode === 'register' && (
              <div className="login-input-group">

                <label>Full Name</label>

                <div className="login-input-wrapper">
                  <UserRound size={19} />

                  <input
                    type="text"
                    name="name"
                    placeholder="Enter your full name"
                    value={formData.name}
                    onChange={handleChange}
                    required
                  />
                </div>

              </div>
            )}

            <div className="login-input-group">

              <label>Email Address</label>

              <div className="login-input-wrapper">
                <Mail size={19} />

                <input
                  type="email"
                  name="email"
                  placeholder="Enter your email address"
                  value={formData.email}
                  onChange={handleChange}
                  required
                />
              </div>

            </div>

            {mode !== 'forgot' && (
              <div className="login-input-group">

                <label>Password</label>

                <div className="login-input-wrapper password-input-wrapper">

                  <LockKeyhole size={19} />

                  <input
                    type={showPassword ? 'text' : 'password'}
                    name="password"
                    placeholder="Enter your password"
                    value={formData.password}
                    onChange={handleChange}
                    minLength={6}
                    required
                  />

                  <button
                    type="button"
                    className="password-toggle-button"
                    onClick={() => setShowPassword(!showPassword)}
                    aria-label={
                      showPassword ? 'Hide password' : 'Show password'
                    }
                    title={
                      showPassword ? 'Hide password' : 'Show password'
                    }
                  >
                    {showPassword ? (
                      <EyeOff size={19} />
                    ) : (
                      <Eye size={19} />
                    )}
                  </button>

                </div>

              </div>
            )}

            {mode === 'login' && (
              <div className="login-options">

                <label className="remember-option">
                  <input
                    type="checkbox"
                    checked={rememberMe}
                    onChange={(event) => setRememberMe(event.target.checked)}
                  />
                  Remember me
                </label>

                <button
                  type="button"
                  onClick={() => setMode('forgot')}
                >
                  Forgot password?
                </button>

              </div>
            )}

            <button
              type="submit"
              className="login-submit-button"
              disabled={loading}
            >
              {loading
                ? 'PLEASE WAIT...'
                : mode === 'login'
                ? 'SIGN IN'
                : mode === 'register'
                ? 'CREATE ACCOUNT'
                : 'SEND RESET REQUEST'}

              {!loading && <ArrowRight size={18} />}
            </button>

          </form>

          {/* GOOGLE SIGN-IN */}

          {mode === 'login' && (
            <>
              <div className="login-divider">
                <span></span>
                OR CONTINUE WITH
                <span></span>
              </div>

              <button
                type="button"
                onClick={handleGoogleSignIn}
                disabled={loading}
                className="google-login-button"
              >
                <span className="google-icon">G</span>
                CONTINUE WITH GOOGLE
              </button>
            </>
          )}

          {mode === 'login' && (
            <div className="login-switch delivery-registration-link">
              <span>Want to deliver with MAISON?</span>
              <Link to="/delivery-partner-register">
                Register as a Delivery Partner
              </Link>
            </div>
          )}

          <div className="login-switch">

            {mode === 'login' && (
              <>
                Don't have an account?

                <button
                  type="button"
                  onClick={() => {
                    setFormData({
                      name: '',
                      email: formData.email,
                      password: '',
                    });

                    setShowPassword(false);
                    setMode('register');
                  }}
                >
                  Create Account
                </button>
              </>
            )}

            {mode === 'register' && (
              <>
                Already have an account?

                <button
                  type="button"
                  onClick={() => {
                    setShowPassword(false);
                    setMode('login');
                  }}
                >
                  Sign In
                </button>
              </>
            )}

            {mode === 'forgot' && (
              <button
                type="button"
                onClick={() => setMode('login')}
              >
                Back to Sign In
              </button>
            )}

          </div>

        </div>

      </section>

    </main>
  );
}

export default Login;
