import { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  CarFront,
  CheckCircle2,
  Eye,
  EyeOff,
  FileText,
  LockKeyhole,
  Mail,
  MapPin,
  Phone,
  UserRound,
} from 'lucide-react';
import {
  createUserWithEmailAndPassword,
  signOut,
} from 'firebase/auth';
import {
  doc,
  serverTimestamp,
  setDoc,
} from 'firebase/firestore';

import SEO from '../components/SEO';
import toast from 'react-hot-toast';
import { auth, db, setAuthPersistence } from '../firebase';
import './DeliveryPartnerRegistration.css';

const initialForm = {
  name: '',
  email: '',
  phone: '',
  password: '',
  confirmPassword: '',
  vehicleType: '',
  vehicleNumber: '',
  drivingLicenceNumber: '',
  address: '',
  city: '',
  state: '',
  pincode: '',
};

const vehicleTypes = ['Motorcycle', 'Scooter', 'Car', 'Van', 'Other'];

function DeliveryPartnerRegistration() {
  const [formData, setFormData] = useState(initialForm);
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [submitted, setSubmitted] = useState(false);

  const handleChange = event => {
    const { name, value } = event.target;

    setFormData(previous => ({
      ...previous,
      [name]: name === 'pincode'
        ? value.replace(/\D/g, '').slice(0, 6)
        : value,
    }));
  };

  const validateForm = () => {
    const phone = formData.phone.trim();
    const pincode = formData.pincode.trim();
    const vehicleNumber = formData.vehicleNumber.trim();
    const licenceNumber = formData.drivingLicenceNumber.trim();

    if (formData.password !== formData.confirmPassword) {
      return 'Passwords do not match.';
    }

    if (!/^\+?[0-9\s-]{10,15}$/.test(phone)) {
      return 'Enter a valid phone number.';
    }

    if (!/^\d{6}$/.test(pincode)) {
      return 'Enter a valid 6-digit pincode.';
    }

    if (!/^[A-Za-z0-9][A-Za-z0-9\s-]{2,19}$/.test(vehicleNumber)) {
      return 'Enter a valid vehicle number.';
    }

    if (!/^[A-Za-z0-9][A-Za-z0-9\s/-]{4,29}$/.test(licenceNumber)) {
      return 'Enter a valid driving licence number.';
    }

    return '';
  };

  const handleSubmit = async event => {
    event.preventDefault();
    if (loading) return;

    const validationError = validateForm();
    if (validationError) {
      toast.error(validationError);
      return;
    }

    setLoading(true);

    try {
      await setAuthPersistence(false);
      const normalizedEmail = formData.email.trim().toLowerCase();
      const credential = await createUserWithEmailAndPassword(
        auth,
        normalizedEmail,
        formData.password
      );

      await setDoc(doc(db, 'users', credential.user.uid), {
        name: formData.name.trim(),
        email: credential.user.email || normalizedEmail,
        phone: formData.phone.trim(),
        role: 'deliveryPartner',
        approvalStatus: 'pending',
        availabilityStatus: 'available',
        vehicleType: formData.vehicleType,
        vehicleNumber: formData.vehicleNumber.trim().toUpperCase(),
        drivingLicenceNumber: formData.drivingLicenceNumber.trim().toUpperCase(),
        address: formData.address.trim(),
        city: formData.city.trim(),
        state: formData.state.trim(),
        pincode: formData.pincode.trim(),
        createdAt: serverTimestamp(),
      });

      await signOut(auth);
      setSubmitted(true);
      toast.success('Your registration is submitted. Please wait for admin approval.');
    } catch (error) {
      console.error('Delivery partner registration error:', error);
      if (auth.currentUser) {
        await signOut(auth).catch(() => undefined);
      }
      toast.error({
        'auth/email-already-in-use': 'An account with this email already exists.',
        'auth/invalid-email': 'Enter a valid email address.',
        'auth/weak-password': 'Password must contain at least 6 characters.',
        'auth/network-request-failed': 'Network error. Please try again.',
        'permission-denied': 'Unable to submit your registration. Please try again.',
      }[error.code] || 'Unable to submit your registration. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  if (submitted) {
    return (
      <main className="delivery-registration-page">
        <SEO title="Registration Submitted | MAISON" description="MAISON delivery partner registration status." robots="noindex, nofollow" />
        <section className="delivery-registration-card delivery-registration-success">
          <Link to="/" className="delivery-registration-brand">MAISON</Link>
          <CheckCircle2 size={52} aria-hidden="true" />
          <h1>Registration Submitted</h1>
          <p>Your registration is submitted. Please wait for admin approval.</p>
          <Link to="/login" className="delivery-registration-button">
            Return to Sign In <ArrowRight size={17} />
          </Link>
        </section>
      </main>
    );
  }

  return (
    <main className="delivery-registration-page">
      <SEO title="Delivery Partner Registration | MAISON" description="Apply to become a MAISON delivery partner." robots="noindex, nofollow" />
      <section className="delivery-registration-card">
        <Link to="/" className="delivery-registration-brand">MAISON</Link>
        <div className="delivery-registration-heading">
          <span>MAISON DELIVERY NETWORK</span>
          <h1>Become a Delivery Partner</h1>
          <p>Submit your details for review by the MAISON operations team.</p>
        </div>

        <form onSubmit={handleSubmit} className="delivery-registration-form">
          <fieldset>
            <legend>Personal details</legend>
            <div className="delivery-registration-grid">
              <Input icon={UserRound} label="Full Name" name="name" value={formData.name} onChange={handleChange} required />
              <Input icon={Mail} label="Email Address" name="email" type="email" value={formData.email} onChange={handleChange} required />
              <Input icon={Phone} label="Phone Number" name="phone" type="tel" value={formData.phone} onChange={handleChange} required />
            </div>
          </fieldset>

          <fieldset>
            <legend>Account security</legend>
            <div className="delivery-registration-grid">
              <PasswordInput label="Password" name="password" value={formData.password} onChange={handleChange} show={showPassword} onToggle={() => setShowPassword(previous => !previous)} />
              <PasswordInput label="Confirm Password" name="confirmPassword" value={formData.confirmPassword} onChange={handleChange} show={showConfirmPassword} onToggle={() => setShowConfirmPassword(previous => !previous)} />
            </div>
          </fieldset>

          <fieldset>
            <legend>Vehicle and licence</legend>
            <div className="delivery-registration-grid">
              <label className="delivery-registration-field">
                <span><CarFront size={16} /> Vehicle Type</span>
                <select name="vehicleType" value={formData.vehicleType} onChange={handleChange} required>
                  <option value="">Select vehicle type</option>
                  {vehicleTypes.map(type => <option key={type} value={type}>{type}</option>)}
                </select>
              </label>
              <Input icon={CarFront} label="Vehicle Number" name="vehicleNumber" value={formData.vehicleNumber} onChange={handleChange} required />
              <Input icon={FileText} label="Driving Licence Number" name="drivingLicenceNumber" value={formData.drivingLicenceNumber} onChange={handleChange} required />
            </div>
          </fieldset>

          <fieldset>
            <legend>Address</legend>
            <div className="delivery-registration-grid">
              <Input icon={MapPin} label="Address" name="address" value={formData.address} onChange={handleChange} className="delivery-registration-wide" required />
              <Input label="City" name="city" value={formData.city} onChange={handleChange} required />
              <Input label="State" name="state" value={formData.state} onChange={handleChange} required />
              <Input label="Pincode" name="pincode" type="text" inputMode="numeric" maxLength={6} value={formData.pincode} onChange={handleChange} required />
            </div>
          </fieldset>

          <button type="submit" className="delivery-registration-button" disabled={loading}>
            {loading ? 'SUBMITTING...' : 'SUBMIT REGISTRATION'}
            {!loading && <ArrowRight size={17} />}
          </button>
        </form>

        <p className="delivery-registration-footer">
          Already registered? <Link to="/login">Return to Sign In</Link>
        </p>
      </section>
    </main>
  );
}

function Input({ icon: Icon, label, className = '', ...props }) {
  return (
    <label className={`delivery-registration-field ${className}`}>
      <span>{Icon && <Icon size={16} />} {label}</span>
      <input {...props} />
    </label>
  );
}

function PasswordInput({ label, name, value, onChange, show, onToggle }) {
  return (
    <label className="delivery-registration-field">
      <span><LockKeyhole size={16} /> {label}</span>
      <div className="delivery-registration-password">
        <input type={show ? 'text' : 'password'} name={name} value={value} onChange={onChange} minLength={6} required />
        <button type="button" onClick={onToggle} aria-label={show ? `Hide ${label}` : `Show ${label}`}>
          {show ? <EyeOff size={17} /> : <Eye size={17} />}
        </button>
      </div>
    </label>
  );
}

export default DeliveryPartnerRegistration;
