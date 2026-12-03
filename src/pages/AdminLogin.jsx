import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';

import {
  LockKeyhole,
  Mail,
  ArrowRight,
  ShieldCheck,
} from 'lucide-react';

import {
  GoogleAuthProvider,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
} from 'firebase/auth';
import { doc, getDoc } from 'firebase/firestore';

import toast from 'react-hot-toast';
import SEO from '../components/SEO';
import { auth, db, setAuthPersistence } from '../firebase';

import './Login.css';

function AdminLogin() {
  const navigate = useNavigate();

  const [formData, setFormData] = useState({
    email: '',
    password: '',
  });
  const [rememberMe, setRememberMe] = useState(false);
  const [loading, setLoading] = useState(false);

  const handleChange = (event) => {
    setFormData({
      ...formData,
      [event.target.name]: event.target.value,
    });
  };

  const redirectAdmin = async (user) => {
    const userSnapshot = await getDoc(doc(db, 'users', user.uid));

    if (!userSnapshot.exists() || userSnapshot.data().role !== 'admin') {
      await signOut(auth);
      const error = new Error('ADMIN_ACCESS_REQUIRED');
      error.code = 'auth/admin-access-required';
      throw error;
    }

    toast.success('Welcome to the MAISON Admin Dashboard!');
    navigate('/admin-dashboard', { replace: true });
  };

  const handleGoogleSignIn = async () => {
    if (loading) return;

    setLoading(true);

    try {
      await setAuthPersistence(rememberMe);

      const provider = new GoogleAuthProvider();
      provider.setCustomParameters({ prompt: 'select_account' });

      const result = await signInWithPopup(auth, provider);
      await redirectAdmin(result.user);
    } catch (error) {
      console.error('Admin Google authentication error:', error);

      const errorMessages = {
        'auth/admin-access-required':
          'This Firebase account is not authorized for administration.',
        'auth/popup-closed-by-user': 'Google sign-in was cancelled.',
        'auth/popup-blocked':
          'Your browser blocked the Google sign-in popup.',
        'auth/cancelled-popup-request': 'Google sign-in was cancelled.',
        'auth/account-exists-with-different-credential':
          'This email uses a different sign-in method. Use that method first.',
        'auth/network-request-failed':
          'Network error. Please check your internet connection.',
        'auth/persistence-unavailable':
          'Unable to save your sign-in session in this browser.',
      };

      toast.error(
        errorMessages[error.code] || 'Admin Google sign-in failed.'
      );
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = async (event) => {
    event.preventDefault();

    if (loading) return;

    setLoading(true);

    try {
      await setAuthPersistence(rememberMe);

      const result = await signInWithEmailAndPassword(
        auth,
        formData.email.trim().toLowerCase(),
        formData.password
      );

      await redirectAdmin(result.user);
    } catch (error) {
      console.error('Admin authentication error:', error);

      const errorMessages = {
        'auth/admin-access-required':
          'This Firebase account is not authorized for administration.',
        'auth/invalid-credential': 'Incorrect email or password.',
        'auth/user-not-found': 'No admin account found with this email.',
        'auth/wrong-password': 'Incorrect email or password.',
        'auth/too-many-requests':
          'Too many attempts. Please try again later.',
        'auth/user-disabled': 'This admin account has been disabled.',
        'auth/invalid-email': 'Please enter a valid email address.',
        'auth/persistence-unavailable':
          'Unable to save your sign-in session in this browser.',
      };

      toast.error(
        errorMessages[error.code] || 'Admin sign-in failed. Please try again.'
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <main className="login-page">

      <SEO
        title="Admin Login | MAISON"
        description="Secure administration access for MAISON."
        robots="noindex, nofollow"
      />

      <section className="login-image-panel">
        <div className="login-image-overlay"></div>

        <div className="login-image-content">
          <span>MAISON ADMINISTRATION</span>

          <h1>
            Manage.
            <br />
            <i>Lead.</i>
          </h1>

          <p>
            Welcome to the MAISON administration portal.
            Manage your store operations through one central platform.
          </p>

          <div className="login-image-footer">
            MAISON · ADMINISTRATION PORTAL
          </div>
        </div>
      </section>

      <section className="login-form-panel">
        <div className="login-form-container">

          <Link to="/" className="login-brand">
            MAISON
            <span>ADMINISTRATION</span>
          </Link>

          <div className="login-heading">
            <span>SECURE ADMIN ACCESS</span>

            <h2>Welcome Back.</h2>

            <p>
              Sign in with your authorized administrator account.
            </p>
          </div>

          <form className="login-form" onSubmit={handleSubmit}>

            <div className="login-input-group">
              <label>Email Address</label>

              <div className="login-input-wrapper">
                <Mail size={19} />

                <input
                  type="email"
                  name="email"
                  placeholder="Enter your admin email"
                  value={formData.email}
                  onChange={handleChange}
                  required
                />
              </div>
            </div>

            <div className="login-input-group">
              <label>Password</label>

              <div className="login-input-wrapper">
                <LockKeyhole size={19} />

                <input
                  type="password"
                  name="password"
                  placeholder="Enter your password"
                  value={formData.password}
                  onChange={handleChange}
                  minLength={6}
                  required
                />
              </div>
            </div>

            <div className="login-options">
              <label className="remember-option">
                <input
                  type="checkbox"
                  checked={rememberMe}
                  onChange={(event) => setRememberMe(event.target.checked)}
                />
                Remember me
              </label>
            </div>

            <button
              type="submit"
              className="login-submit-button"
              disabled={loading}
            >
              {loading ? 'PLEASE WAIT...' : 'ADMIN SIGN IN'}
              <ArrowRight size={18} />
            </button>

          </form>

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

          <div className="login-switch">
            <Link to="/login">
              Back to Customer Login
            </Link>
          </div>

          <div className="login-bottom-note">
            <ShieldCheck size={14} />
            AUTHORIZED ADMINISTRATORS ONLY · MAISON
          </div>

        </div>
      </section>

    </main>
  );
}

export default AdminLogin;
